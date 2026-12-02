// Woken by pg_cron only when work exists (see public.housekeeping) to keep
// invocations — and cost — near zero.
import { admin, HttpError, isServiceCall, json, serve } from "../_shared/http.ts";
import { refundOrder } from "../_shared/refunds.ts";
import { RECORDINGS_BUCKET } from "../_shared/recording.ts";

serve(async (req) => {
  if (!isServiceCall(req)) throw new HttpError(401, "service only");
  const db = admin();

  const { data: due } = await db.from("orders").select("id").eq("status", "refund_pending").limit(50);
  for (const o of due ?? []) {
    try { await refundOrder(db, o.id, "sla"); } catch (e) { console.error("refund failed", o.id, e); }
  }

  // Call recordings past app_settings.audio_retention_days: delete files, then rows.
  const { data: settings } = await db.from("app_settings").select("audio_retention_days").eq("id", 1).single();
  const days = Math.max(1, settings?.audio_retention_days ?? 90);
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data: old } = await db.from("call_recordings").select("id, storage_path").lt("created_at", cutoff).limit(100);
  if (old?.length) {
    const { error } = await db.storage.from(RECORDINGS_BUCKET).remove(old.map((r) => r.storage_path));
    if (!error) await db.from("call_recordings").delete().in("id", old.map((r) => r.id));
    else console.error("recording cleanup failed", error.message);
  }
  return json({ refunds: due?.length ?? 0, recordings_removed: old?.length ?? 0 });
});
