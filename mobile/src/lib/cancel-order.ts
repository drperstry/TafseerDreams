import { callFn } from "./supabase";

export type PaymentOutcome = "paid" | "pending" | "cancelled";

/**
 * Releases an order whose payment was not finished. The server answers with the real
 * order state: it stays "paid" or "pending" (webhook on its way) when the payment went
 * through after all. Throws when the server could not be reached or refused.
 */
export async function releaseUnpaidOrder(orderId: string): Promise<PaymentOutcome> {
  const res = await callFn<{ status?: string; paid?: boolean }>("payments", { action: "cancel_pending", order_id: orderId });
  // No status: a payments function deployed before this app version.
  if (!res.status) return res.paid ? "paid" : "cancelled";
  if (res.status === "pending_payment") return "pending";
  return res.status === "cancelled" ? "cancelled" : "paid";
}
