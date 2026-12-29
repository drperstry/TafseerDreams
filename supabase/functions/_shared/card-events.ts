import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { activateOrder } from "./orders.ts";
import { stripe } from "./stripe.ts";

/**
 * payment_intent.succeeded: activates the order, or refunds a payment that came after it was
 * cancelled. Throws when the order could not be read, so the webhook answers 500 and Stripe
 * sends the event again (every step is safe to repeat).
 */
export async function cardPaymentSucceeded(db: SupabaseClient, pi: any): Promise<void> {
  const orderId = pi.metadata?.order_id;
  if (!orderId) return;
  const { data: order, error } = await db.from("orders")
    .select("id, status, user_id, price_cents, currency, payment_intent_id").eq("id", orderId).maybeSingle();
  if (error) throw new Error(`reading order ${orderId} failed: ${error.message}`);
  // Only the PaymentIntent we created for this order, for the full amount, can activate it.
  if (!order || order.payment_intent_id !== pi.id
    || pi.amount_received < order.price_cents
    || String(pi.currency).toLowerCase() !== String(order.currency).toLowerCase()) {
    await notifyAdmins(db, "⚠️ دفعة لا تطابق الطلب", `${pi.id} → ${orderId}`, { type: "payment_mismatch", order_id: orderId });
    return;
  }
  // Activation can lose a race with a cancel: re-check the status it ended with.
  const status = order.status === "pending_payment" ? await activateOrder(db, orderId) : order.status;
  // The re-check failed: a cancelled order would keep the money, so let Stripe retry.
  if (status === "unknown") throw new Error(`status of order ${orderId} after activation is unknown`);
  if (status === "cancelled") {
    // Paid after the order expired or was cancelled: never keep money without delivering.
    await stripe.refunds.create(
      { payment_intent: pi.id, reverse_transfer: !!pi.transfer_data, refund_application_fee: !!pi.application_fee_amount, metadata: { reason: "late_payment" } },
      { idempotencyKey: `late-refund-${pi.id}` },
    );
    await db.from("notifications").insert({
      user_id: order.user_id, title: "تم استرداد المبلغ",
      body: "انتهت صلاحية الطلب قبل اكتمال الدفع، وأعدنا لك المبلغ كاملاً",
      data: { type: "order", order_id: orderId },
    });
  }
}

/**
 * payment_intent.canceled: a failed attempt is not final (the user can retry); only a
 * cancelled intent ends the order. Throws on a database error so Stripe retries.
 */
export async function cardPaymentCanceled(db: SupabaseClient, pi: any): Promise<void> {
  const orderId = pi.metadata?.order_id;
  if (!orderId) return;
  const { error } = await db.from("orders").update({ status: "cancelled" })
    .eq("id", orderId).eq("payment_intent_id", pi.id).eq("status", "pending_payment");
  if (error) throw new Error(`cancelling order ${orderId} failed: ${error.message}`);
}

export async function notifyAdmins(db: SupabaseClient, title: string, body: string, data: Record<string, unknown>) {
  const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
  if (admins?.length) await db.from("notifications").insert(admins.map((a) => ({ user_id: a.id, title, body, data })));
}
