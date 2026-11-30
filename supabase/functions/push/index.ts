// Push notifications:
//  - dispatch   : (service) deliver one row of public.notifications
//  - offer      : mofaser -> own followers (rate-limited by admin setting)
//  - broadcast  : admin -> mofasers | users | all | one user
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

    const { data: settings } = await db.from("app_settings").select("max_offers_per_day").eq("id", 1).single();
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await db.from("offers").select("id", { count: "exact", head: true })
      .eq("mofaser_id", caller.user.id).gte("created_at", since);
    if ((count ?? 0) >= (settings?.max_offers_per_day ?? 2)) throw new HttpError(429, "daily offer limit reached");

    const { data: offer, error } = await db.from("offers").insert({
      mofaser_id: caller.user.id,
      title: offerTitle,
      body: offerBody,
      service_id: service_id ?? null,
      discount_percent: discount,
      expires_at: expires_at ?? null,
    }).select("id").single();
    if (error) throw new HttpError(400, error.message);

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

  if (body.action === "broadcast") {
    if (caller.profile.role !== "admin") throw new HttpError(403, "admin only");
    const { audience, title, message, user_id } = body;
    if (!title || !message) throw new HttpError(400, "title and message required");

    let ids: string[] = [];
    if (user_id) ids = [user_id];
    else {
      const roles = audience === "mofasers" ? ["mofaser"] : audience === "users" ? ["user"] : ["user", "mofaser"];
      for (let from = 0; ; from += 1000) {
        const { data } = await db.from("profiles").select("id").in("role", roles).range(from, from + 999);
        ids.push(...(data ?? []).map((r) => r.id));
        if (!data || data.length < 1000) break;
      }
    }
    for (let i = 0; i < ids.length; i += 1000) {
      await db.from("notifications").insert(ids.slice(i, i + 1000).map((uid) => ({
        user_id: uid, title, body: message, data: { type: "broadcast", silent: "true" },
      })));
    }
    const sent = await pushToUsers(db, ids, { title, body: message, data: { type: "broadcast" } });
    await db.from("broadcasts").insert({
      admin_id: caller.user.id, audience: user_id ? "all" : (audience ?? "all"), title, body: message, recipients: ids.length,
    });
    return json({ recipients: ids.length, sent });
  }

  throw new HttpError(400, "unknown action");
});
