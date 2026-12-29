import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { cancelMoyasarInvoice, settleMoyasarOrder } from "./moyasar.ts";
import { stripe } from "./stripe.ts";

/**
 * The dreamer left the payment without paying: releases their unpaid order.
 * Returns the order's real status afterwards ("cancelled" when it was released,
 * "pending_payment" when a card payment went through and the webhook is about to
 * activate it), or null when the caller has no such order. Throws on database errors.
 */
export async function cancelPendingOrder(db: SupabaseClient, orderId: string, userId: string): Promise<string | null> {
  const { data: order, error } = await db.from("orders")
    .select("id, status, user_id, price_cents, currency, payment_provider, provider_payment_id, payment_intent_id")
    .eq("id", orderId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!order) return null;
  if (order.status !== "pending_payment") return order.status;

  if (order.payment_provider === "moyasar" && order.provider_payment_id) {
    // Paid already (closed the page before the redirect)? Then activate instead of cancelling.
    const settled = await settleMoyasarOrder(db, order);
    if (settled !== "pending_payment") return settled;
    await cancelMoyasarInvoice(order.provider_payment_id);
  }
  // Stop the intent before the order, so it can't be paid after the order is gone.
  if (order.payment_intent_id && await intentPaid(order.payment_intent_id)) return "pending_payment";

  const { data: rows, error: failed } = await db.from("orders").update({ status: "cancelled" })
    .eq("id", orderId).eq("user_id", userId).eq("status", "pending_payment").select("id");
  if (failed) throw failed;
  if (rows?.length) return "cancelled";

  // Paid or cancelled meanwhile (webhook, housekeeping): answer with what the order is now.
  const { data: now, error: unread } = await db.from("orders").select("status").eq("id", orderId).single();
  if (unread) throw unread;
  return now.status;
}

/** Cancels the PaymentIntent; true when it can't be cancelled because the payment went through. */
async function intentPaid(id: string): Promise<boolean> {
  try {
    await stripe.paymentIntents.cancel(id);
    return false;
  } catch {
    // Stripe unreachable: the order is still released, and the webhook refunds a late payment.
    const intent = await stripe.paymentIntents.retrieve(id).catch(() => null);
    return intent?.status === "succeeded" || intent?.status === "processing";
  }
}
