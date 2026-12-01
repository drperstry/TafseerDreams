// Account actions: delete account (App Store requirement), signed audio URLs.
import { admin, HttpError, json, requireUser, serve } from "../_shared/http.ts";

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
      await db.from("services").update({ active: false }).eq("mofaser_id", caller.user.id);
      const { error } = await db.auth.admin.deleteUser(caller.user.id, true); // soft delete keeps FK integrity
      if (error) throw error;
      return json({ ok: true });
    }
    default:
      throw new HttpError(400, "unknown action");
  }
});
