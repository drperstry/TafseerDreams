// Push notifications:
//  - dispatch           : (service) deliver one row of public.notifications
//  - dispatch_broadcast : (service) push fan-out for public.admin_broadcast()
//                         (admins call that SQL RPC: one statement writes the broadcast + inbox rows)
//  - offer              : mofaser -> own followers (daily cap enforced in SQL)
import { admin, HttpError, isServiceCall, json, requireFeature, requireUser, serve } from "../_shared/http.ts";
import { pushToUsers } from "../_shared/push.ts";

serve(async (req, body) => {
  const db = admin();

  if (body.action === "dispatch") {
    if (!isServiceCall(req)) throw new HttpError(401, "service only");
    const { data: n } = await db.from("notifications").select("*").eq("id", body.notification_id).single();
    if (!n) return json({ sent: 0 });
    const sent = await pushToUsers(db, [n.user_id], {
      title: n.title,
      body: n.body,
      data: n.data,
      threadId: n.data?.conversation_id,
    });
    return json({ sent });
  }

  // The inbox rows were written silently in SQL; this sends the pushes
  // (Expo batches of 100 with a fetch timeout, see _shared/push.ts).
  if (body.action === "dispatch_broadcast") {
    if (!isServiceCall(req)) throw new HttpError(401, "service only");
    const { data: b } = await db.from("broadcasts").select("id, audience, title, body, target_user_id")
      .eq("id", body.broadcast_id).single();
    if (!b) return json({ sent: 0 });
    const ids: string[] = [];
    if (b.target_user_id) ids.push(b.target_user_id);
    else {
      const roles = b.audience === "mofasers" ? ["mofaser"] : b.audience === "users" ? ["user"] : ["user", "mofaser"];
      for (let from = 0; ; from += 1000) {
        const { data } = await db.from("profiles").select("id").in("role", roles).order("id").range(from, from + 999);
        ids.push(...(data ?? []).map((r) => r.id));
        if (!data || data.length < 1000) break;
      }
    }
    const sent = await pushToUsers(db, ids, { title: b.title, body: b.body, data: { type: "broadcast", broadcast_id: b.id } });
    return json({ recipients: ids.length, sent });
  }

  const caller = await requireUser(req, db);

  if (body.action === "offer") {
    if (caller.profile.role !== "mofaser") throw new HttpError(403, "mofasers only");
    await requireFeature(db, "offers");
    const { title, message, service_id, discount_percent, expires_at } = body;
    if (!title || !message) throw new HttpError(400, "title and message required");
    const offerTitle = String(title).slice(0, 80);
    const offerBody = String(message).slice(0, 300);
    const discount = discount_percent == null || discount_percent === "" ? null : Number(discount_percent);
    if (discount !== null && (!Number.isInteger(discount) || discount < 1 || discount > 90)) {
      throw new HttpError(400, "discount must be 1-90");
    }
    if (service_id) {
      const { data: own } = await db.from("services").select("id").eq("id", service_id).eq("mofaser_id", caller.user.id).maybeSingle();
      if (!own) throw new HttpError(400, "unknown service");
    }
    let expiresAt: string | null = null;
    if (expires_at != null && expires_at !== "") {
      const ts = new Date(String(expires_at)).getTime();
      if (!Number.isFinite(ts) || ts <= Date.now() || ts > Date.now() + 30 * 86_400_000) {
        throw new HttpError(400, "expires_at must be within the next 30 days");
      }
      expiresAt = new Date(ts).toISOString();
    }

    // The daily cap (app_settings.max_offers_per_day) is enforced by the SQL trigger
    // offers_daily_limit under an advisory lock, so parallel requests can't slip past it.
    const { data: offer, error } = await db.from("offers").insert({
      mofaser_id: caller.user.id,
      title: offerTitle,
      body: offerBody,
      service_id: service_id ?? null,
      discount_percent: discount,
      expires_at: expiresAt,
    }).select("id").single();
    if (error) {
      if (error.message?.includes("daily_offer_limit")) throw new HttpError(429, "daily offer limit reached");
      if (error.message?.includes("feature disabled")) throw new HttpError(403, "feature disabled: offers");
      console.error("offer insert failed", error);
      throw new HttpError(400, "could not create offer");
    }

    const followerIds: string[] = [];
    for (let from = 0; ; from += 1000) {
      const { data } = await db.from("follows").select("follower_id")
        .eq("mofaser_id", caller.user.id).eq("notify_offers", true).range(from, from + 999);
      followerIds.push(...(data ?? []).map((r) => r.follower_id));
      if (!data || data.length < 1000) break;
    }
    // In-app inbox rows are written silently (push is sent in bulk below — 1 call per 100 devices).
    for (let i = 0; i < followerIds.length; i += 1000) {
      await db.from("notifications").insert(followerIds.slice(i, i + 1000).map((uid) => ({
        user_id: uid, title: `${caller.profile.display_name}: ${offerTitle}`, body: offerBody,
        data: { type: "offer", offer_id: offer.id, mofaser_id: caller.user.id, silent: "true" },
      })));
    }
    const sent = await pushToUsers(db, followerIds, {
      title: `${caller.profile.display_name}: ${offerTitle}`,
      body: offerBody,
      data: { type: "offer", offer_id: offer.id, mofaser_id: caller.user.id },
    });
    await db.from("offers").update({ recipients: followerIds.length }).eq("id", offer.id);
    return json({ offer_id: offer.id, followers: followerIds.length, sent });
  }

  throw new HttpError(400, "unknown action");
});
