import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { stripe } from "./stripe.ts";

export async function refundOrder(db: SupabaseClient, orderId: string, reason: string): Promise<void> {
  const { data: order } = await db.from("orders").select("*").eq("id", orderId).single();
  if (!order || ["refunded", "cancelled", "pending_payment"].includes(order.status)) return;

  // Bank transfers have no card processor: an admin must send the money back by hand.
  const manual = order.price_cents > 0 && !order.payment_intent_id;
  if (order.price_cents > 0 && order.payment_intent_id) {
    // Idempotent at Stripe, so a retry after a failure below is safe.
    await stripe.refunds.create(
      { payment_intent: order.payment_intent_id, reverse_transfer: true, refund_application_fee: true, metadata: { reason } },
      { idempotencyKey: `refund-${orderId}` },
    );
  }
  // Claim the order so a concurrent call (cron + admin) can't book the refund twice.
  const { data: claimed } = await db.from("orders").update({ status: "refunded" })
    .eq("id", orderId).eq("status", order.status).select("id");
  if (!claimed?.length) return;

  if (order.price_cents > 0) {
    await db.from("ledger_entries").insert({
      order_id: orderId, mofaser_id: order.mofaser_id, kind: "refund",
      amount_cents: order.mofaser_earnings_cents, currency: order.currency, note: reason,
    });
  }
  if (order.conversation_id) await db.from("conversations").update({ is_open: false }).eq("id", order.conversation_id);
  await db.from("notifications").insert([
    { user_id: order.user_id, title: "تم استرداد المبلغ",
      body: manual ? "سنعيد لك قيمة الطلب كاملة بحوالة بنكية قريباً" : "أعدنا لك قيمة الطلب كاملة",
      data: { type: "order", order_id: orderId } },
    { user_id: order.mofaser_id, title: "تم إلغاء طلب", body: reason === "sla" ? "انتهت مهلة الرد" : "ألغت الإدارة الطلب", data: { type: "order", order_id: orderId } },
  ]);
  if (manual) {
    const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
    if (admins?.length) {
      await db.from("notifications").insert(admins.map((a) => ({
        user_id: a.id, title: "⚠️ استرداد حوالة بنكية مطلوب",
        body: `${(order.price_cents / 100).toFixed(2)} ${order.currency}`,
        data: { type: "manual_refund", order_id: orderId },
      })));
    }
  }
}
