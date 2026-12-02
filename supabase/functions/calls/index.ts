// Voice calls via LiveKit (WebRTC, DTLS-SRTP encrypted). Calls are recorded with consent
// (feature_call_recording): a token needs `consent: true`, and once both participants have
// consented the room is recorded to Storage (_shared/recording.ts, migration 034). Only issued for
// consultation orders bought as `voice_call`, for admin<->mofaser channels and
// support.
//
// Call length is enforced server-side for consultations: the first token opens
// a row in public.call_sessions (ends_at = now + purchased minutes); later
// tokens only get the remaining time and are refused once it is used up. A
// per-minute pure-SQL cron job (public.end_overdue_calls) calls this function
// with `end_overdue` only when a session ran past its end; the LiveKit room is
// then deleted, which disconnects everyone.
import { AccessToken, RoomServiceClient } from "npm:livekit-server-sdk@2";
import { admin, HttpError, isServiceCall, json, requireFeature, requireUser, serve } from "../_shared/http.ts";
import { recordingUrl, startRecording } from "../_shared/recording.ts";

serve(async (req, body) => {
  const db = admin();

  if (body.action === "end_overdue") {
    if (!isServiceCall(req)) throw new HttpError(401, "service only");
    return json({ ended: await endOverdue(db) });
  }

  const caller = await requireUser(req, db);

  if (body.action === "recording_url") {
    // Playback for participants of the call's conversation and admins only.
    const { data: rec } = await db.from("call_recordings").select("conversation_id, storage_path, status")
      .eq("id", String(body.recording_id ?? "")).maybeSingle();
    if (!rec) throw new HttpError(404, "not found");
    if (caller.profile.role !== "admin") {
      const { data: m } = await db.from("conversation_members").select("user_id")
        .eq("conversation_id", rec.conversation_id).eq("user_id", caller.user.id).maybeSingle();
      if (!m) throw new HttpError(403, "not allowed");
    }
    const url = rec.status === "failed" ? null : await recordingUrl(db, rec.storage_path);
    if (!url) throw new HttpError(409, "recording_not_ready");
    return json({ url });
  }

  const conversationId: string = body.conversation_id;

  const { data: member } = await db.from("conversation_members").select("user_id")
    .eq("conversation_id", conversationId).eq("user_id", caller.user.id).maybeSingle();
  if (!member) throw new HttpError(403, "not a member");

  const { data: conv } = await db.from("conversations").select("kind, is_open").eq("id", conversationId).single();
  if (!conv?.is_open) throw new HttpError(409, "conversation closed");
  if (conv.kind !== "support") {
    // Blocked pair (user_blocks): no calls either, like messages.
    const { data: blocked } = await db.rpc("conversation_blocked", { conv: conversationId, uid: caller.user.id });
    if (blocked === true) throw new HttpError(403, "user_blocked");
  }

  // Calls are recorded (owner decision): each participant must accept that first.
  const { data: recordingOn } = await db.rpc("feature_enabled", { flag: "call_recording" });
  if (recordingOn !== false) {
    if (body.consent !== true) throw new HttpError(412, "recording_consent_required");
    await db.from("call_consents").insert({ conversation_id: conversationId, user_id: caller.user.id });
  }

  let orderId: string | null = null;
  let seconds = 35 * 60; // admin/support channels: 30 min + 5 min grace
  if (conv.kind === "consultation") {
    const { data: order } = await db.from("orders").select("id, service_kind, status, call_minutes")
      .eq("conversation_id", conversationId).single();
    if (!order || order.service_kind !== "voice_call") throw new HttpError(403, "voice calls are not part of this service");
    if (!["paid", "in_progress", "answered"].includes(order.status)) throw new HttpError(409, "order not active");
    await requireFeature(db, "voice_calls");
    orderId = order.id;
    // The paid minutes start when the second participant asks to join (start_call_session).
    const { data: sessions, error } = await db.rpc("start_call_session", {
      conv: conversationId, minutes: order.call_minutes ?? 15, member: caller.user.id,
    });
    if (error) throw error;
    const session = (sessions as { ends_at: string | null; ended_at: string | null }[] | null)?.[0];
    if (!session) throw new HttpError(500, "no call session");
    if (session.ended_at) throw new HttpError(409, "call time used up");
    if (session.ends_at) {
      seconds = Math.floor((new Date(session.ends_at).getTime() - Date.now()) / 1000);
      if (seconds <= 0) throw new HttpError(409, "call time used up");
    } else {
      // Waiting for the other participant: the token only needs to cover the wait to join.
      seconds = 30 * 60;
    }
  }

  const at = new AccessToken(Deno.env.get("LIVEKIT_API_KEY"), Deno.env.get("LIVEKIT_API_SECRET"), {
    identity: caller.user.id,
    name: caller.profile.display_name,
    ttl: seconds,
  });
  at.addGrant({ room: conversationId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false });
  const token = await at.toJwt();

  // Both participants consented within the last 30 minutes: record this call.
  if (recordingOn !== false) {
    const { count: others } = await db.from("call_consents").select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId).neq("user_id", caller.user.id)
      .gt("consented_at", new Date(Date.now() - 30 * 60_000).toISOString());
    if (others) await startRecording(db, conversationId, orderId);
  }

  if (body.ring) {
    const { data: others } = await db.from("conversation_members").select("user_id")
      .eq("conversation_id", conversationId).neq("user_id", caller.user.id);
    // At most one ring per minute per conversation (rejoining must not spam pushes).
    const { count: recent } = await db.from("notifications").select("id", { count: "exact", head: true })
      .in("user_id", (others ?? []).map((o) => o.user_id))
      .eq("data->>type", "call").eq("data->>conversation_id", conversationId)
      .gt("created_at", new Date(Date.now() - 60_000).toISOString());
    if (!recent) await db.from("notifications").insert((others ?? []).map((o) => ({
      user_id: o.user_id,
      title: "📞 مكالمة واردة",
      body: caller.profile.display_name,
      data: { type: "call", conversation_id: conversationId },
    })));
  }

  return json({ token, url: Deno.env.get("LIVEKIT_URL"), max_minutes: Math.max(1, Math.ceil(seconds / 60)) });
});

/** Deletes the LiveKit room of every overdue call session and marks it ended. */
async function endOverdue(db: ReturnType<typeof admin>): Promise<number> {
  const { data: due } = await db.from("call_sessions").select("id, conversation_id, ends_at")
    .is("ended_at", null).lt("ends_at", new Date().toISOString()).order("ends_at").limit(100);
  if (!due?.length) return 0;
  // RoomServiceClient talks HTTP(S) to the same host the app connects to over WebSocket.
  const host = (Deno.env.get("LIVEKIT_URL") ?? "").replace(/^ws(s?):\/\//, "http$1://");
  const rooms = new RoomServiceClient(host, Deno.env.get("LIVEKIT_API_KEY"), Deno.env.get("LIVEKIT_API_SECRET"));
  const ended: string[] = [];
  for (const s of due) {
    try {
      await rooms.deleteRoom(s.conversation_id);
      ended.push(s.id);
    } catch (e) {
      // Room already gone (nobody joined / everyone left) counts as ended; give up
      // on other errors after 10 minutes so the cron job doesn't wake us forever.
      const msg = String((e as Error)?.message ?? e).toLowerCase();
      if (msg.includes("not found") || msg.includes("404") || Date.parse(s.ends_at) < Date.now() - 10 * 60_000) ended.push(s.id);
      else console.error("deleteRoom failed", s.conversation_id, e);
    }
  }
  if (ended.length) await db.from("call_sessions").update({ ended_at: new Date().toISOString() }).in("id", ended);
  return ended.length;
}
