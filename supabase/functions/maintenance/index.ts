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

  return json({ refunds: due?.length ?? 0 });
});
