import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";
import { stripe } from "./stripe.ts";

/**
 * Creates the PaymentIntent of a pending card order and links it to the order.
 * The webhook only accepts a payment whose intent is saved on the order, so the client
 * secret is handed out only after the save worked. Otherwise nothing can be paid: the
 * intent and the order are cancelled and the dreamer gets "payment_not_started".
 */
export async function openCardCheckout(
  db: SupabaseClient,
  order: { id: string; price_cents: number; currency: string; commission_cents: number },
  connectAccountId: string | null,
): Promise<{ client_secret: string | null }> {
  let intentId: string | null = null;
  try {
    // Destination charge when the mofaser finished Connect onboarding: Stripe
    // splits funds automatically (no manual payout work = lower ops cost).
    const intent = await stripe.paymentIntents.create({
      amount: order.price_cents,
      currency: order.currency.toLowerCase(),
      automatic_payment_methods: { enabled: true },
      metadata: { order_id: order.id },
      ...(connectAccountId
        ? { application_fee_amount: order.commission_cents, transfer_data: { destination: connectAccountId } }
        : {}),
    }, { idempotencyKey: `order-${order.id}` });
    intentId = intent.id;

    const { data: rows, error } = await db.from("orders").update({ payment_intent_id: intent.id })
      .eq("id", order.id).eq("status", "pending_payment").select("id");
    if (error) throw error;
    if (!rows?.length) throw new Error("order is no longer waiting for payment");
    return { client_secret: intent.client_secret };
  } catch (e) {
    console.error(`card checkout for order ${order.id} failed:`, e);
    // Best effort: without the client secret the intent can't be paid, and housekeeping
    // cancels unpaid orders later.
    if (intentId) await stripe.paymentIntents.cancel(intentId).catch(() => {});
    const { error } = await db.from("orders").update({ status: "cancelled" })
      .eq("id", order.id).eq("status", "pending_payment");
    if (error) console.error(`order ${order.id} was not released:`, error);
    throw new HttpError(503, "payment_not_started");
  }
}
