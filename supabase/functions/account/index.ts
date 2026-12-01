// Account actions: delete account (App Store requirement), signed audio URLs.
import { admin, HttpError, json, requireUser, serve } from "../_shared/http.ts";
import { appleConfigured, exchangeAppleCode, revokeAppleToken } from "../_shared/apple.ts";

serve(async (req, body) => {
  const db = admin();
  const caller = await requireUser(req, db);

  switch (body.action) {
    case "delete_account": {
      const { count } = await db.from("orders").select("id", { count: "exact", head: true })
        .or(`user_id.eq.${caller.user.id},mofaser_id.eq.${caller.user.id}`).in("status", ["paid", "in_progress"]);
      if ((count ?? 0) > 0) throw new HttpError(409, "finish or cancel active orders first");
      // Orders/ledger are kept for accounting; personal data is anonymised.
      await db.from("profiles").update({ display_name: "deleted", bio: null, avatar_url: null, is_available: false })
        .eq("id", caller.user.id);
      await db.from("push_tokens").delete().eq("user_id", caller.user.id);
      await db.from("passkey_credentials").delete().eq("user_id", caller.user.id); // no passkey sign-in after deletion
      await db.from("web_push_subscriptions").delete().eq("user_id", caller.user.id);
      await db.from("public_dreams").delete().eq("user_id", caller.user.id); // published dream text leaves /feed and the sitemap
      await db.from("services").update({ active: false }).eq("mofaser_id", caller.user.id);
      // Sign in with Apple: revoke the user's Apple tokens (App Store requirement).
      const { data: apple } = await db.from("apple_tokens").select("refresh_token").eq("user_id", caller.user.id).maybeSingle();
      if (apple && appleConfigured()) {
        try { await revokeAppleToken(apple.refresh_token); } catch (e) { console.error("apple revoke failed", (e as Error).message); }
      }
      await db.from("apple_tokens").delete().eq("user_id", caller.user.id);
      const { error } = await db.auth.admin.deleteUser(caller.user.id, true); // soft delete keeps FK integrity
      if (error) throw error;
      return json({ ok: true });
    }
    case "apple_link": {
      // After Sign in with Apple: keep a refresh token so deletion can revoke it.
      const code = typeof body.code === "string" ? body.code.slice(0, 2000) : "";
      if (!code || !appleConfigured()) return json({ ok: false });
      const refresh = await exchangeAppleCode(code);
      if (refresh) {
        await db.from("apple_tokens").upsert({ user_id: caller.user.id, refresh_token: refresh, updated_at: new Date().toISOString() });
      }
      return json({ ok: !!refresh });
    }
    default:
      throw new HttpError(400, "unknown action");
  }
});
