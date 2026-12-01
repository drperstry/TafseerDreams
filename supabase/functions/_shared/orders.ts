import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/**
 * Called once payment is confirmed (Stripe webhook, admin bank-transfer
 * confirmation) or immediately for free/credit orders. All writes happen in
 * one SQL transaction (public.activate_order, row-locked and idempotent).
 * Throws on failure so the Stripe webhook answers 500 and Stripe retries.
 */
export async function activateOrder(db: SupabaseClient, orderId: string): Promise<string> {
  const { error } = await db.rpc("activate_order", { oid: orderId });
  if (error) throw new Error(`activate_order failed: ${error.message}`);
  // Returns the status afterwards: a cancel (user, housekeeping) can win the row lock just
  // before activation, and then the caller must refund instead of keeping the payment.
  const { data } = await db.from("orders").select("status").eq("id", orderId).single();
  return (data?.status as string | undefined) ?? "unknown";
}
