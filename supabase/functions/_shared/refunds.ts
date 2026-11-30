import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { stripe } from "./stripe.ts";

export async function refundOrder(db: SupabaseClient, orderId: string, reason: string): Promise<void> {
  const { data: order } = await db.from("orders").select("*").eq("id", orderId).single();
  if (!order || ["refunded", "cancelled", "pending_payment"].includes(order.status)) return;

  if (order.payment_intent_id && order.price_cents > 0) {
    await stripe.refunds.create(
      { payment_intent: order.payment_intent_id, reverse_transfer: true, refund_application_fee: true, metadata: { reason } },
      { idempotencyKey: `refund-${orderId}` },
    );
    await db.from("ledger_entries").insert({
      order_id: orderId, mofaser_id: order.mofaser_id, kind: "refund",
      amount_cents: order.mofaser_earnings_cents, currency: order.currency, note: reason,
    });
  }
  await db.from("orders").update({ status: "refunded" }).eq("id", orderId);
  if (order.conversation_id) await db.from("conversations").update({ is_open: false }).eq("id", order.conversation_id);
  await db.from("notifications").insert([
    { user_id: order.user_id, title: "تم استرداد المبلغ", body: "أعدنا لك قيمة الطلب كاملة", data: { type: "order", order_id: orderId } },
    { user_id: order.mofaser_id, title: "تم إلغاء طلب", body: reason === "sla" ? "انتهت مهلة الرد" : "ألغت الإدارة الطلب", data: { type: "order", order_id: orderId } },
  ]);
}
