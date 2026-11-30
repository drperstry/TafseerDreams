// Woken by pg_cron only when work exists (see public.housekeeping) to keep
// invocations — and cost — near zero.
import { admin, HttpError, isServiceCall, json, serve } from "../_shared/http.ts";
import { refundOrder } from "../_shared/refunds.ts";

serve(async (req) => {
  if (!isServiceCall(req)) throw new HttpError(401, "service only");
  const db = admin();

  const { data: due } = await db.from("orders").select("id").eq("status", "refund_pending").limit(50);
  for (const o of due ?? []) {
    try { await refundOrder(db, o.id, "sla"); } catch (e) { console.error("refund failed", o.id, e); }
  }

  // Delete voice notes of closed conversations older than retention window.
  const { data: settings } = await db.from("app_settings").select("audio_retention_days").eq("id", 1).single();
  const cutoff = new Date(Date.now() - (settings?.audio_retention_days ?? 90) * 86_400_000).toISOString();
  const { data: old } = await db.from("messages").select("id, audio_path, conversations!inner(is_open)")
    .eq("kind", "voice").lt("created_at", cutoff).eq("conversations.is_open", false).limit(500);
  const paths = (old ?? []).map((m) => m.audio_path).filter(Boolean) as string[];
  if (paths.length) {
    await db.storage.from("audio").remove(paths);
    await db.from("messages").update({ audio_path: "expired" }).in("id", (old ?? []).map((m) => m.id));
  }
  return json({ refunds: due?.length ?? 0, audio_removed: paths.length });
});
