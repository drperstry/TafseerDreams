// Voice calls via LiveKit (WebRTC, DTLS-SRTP encrypted). Only issued for
// consultation orders bought as `voice_call`, for admin<->mofaser channels and
// support. Token TTL is limited to the purchased minutes to cap cost.
import { AccessToken } from "npm:livekit-server-sdk@2";
import { admin, HttpError, json, requireFeature, requireUser, serve } from "../_shared/http.ts";

serve(async (req, body) => {
  const db = admin();
  const caller = await requireUser(req, db);
  const conversationId: string = body.conversation_id;

  const { data: member } = await db.from("conversation_members").select("user_id")
    .eq("conversation_id", conversationId).eq("user_id", caller.user.id).maybeSingle();
  if (!member) throw new HttpError(403, "not a member");

  const { data: conv } = await db.from("conversations").select("kind, is_open").eq("id", conversationId).single();
  if (!conv?.is_open) throw new HttpError(409, "conversation closed");

  let minutes = 30;
  if (conv.kind === "consultation") {
    const { data: order } = await db.from("orders").select("service_kind, status, call_minutes")
      .eq("conversation_id", conversationId).single();
    if (!order || order.service_kind !== "voice_call") throw new HttpError(403, "voice calls are not part of this service");
    if (!["paid", "in_progress", "answered"].includes(order.status)) throw new HttpError(409, "order not active");
    minutes = order.call_minutes ?? 15;
    await requireFeature(db, "voice_calls");
  }

  const at = new AccessToken(Deno.env.get("LIVEKIT_API_KEY"), Deno.env.get("LIVEKIT_API_SECRET"), {
    identity: caller.user.id,
    name: caller.profile.display_name,
    ttl: `${minutes + 5}m`,
  });
  at.addGrant({ room: conversationId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false });
  const token = await at.toJwt();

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

  return json({ token, url: Deno.env.get("LIVEKIT_URL"), max_minutes: minutes });
});
