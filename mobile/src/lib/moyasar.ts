import { callFn } from "./supabase";

export type HostedOutcome = "paid" | "pending" | "cancelled";

/**
 * After the Moyasar page: the server reads the invoice once (and activates the
 * order if it is paid). If the dreamer left without paying, release the order.
 */
export async function finishMoyasarPayment(orderId: string, returned: boolean): Promise<HostedOutcome> {
  const { status } = await callFn<{ status: string }>("payments", { action: "sync_moyasar", order_id: orderId });
  if (status !== "pending_payment") return status === "cancelled" ? "cancelled" : "paid";
  if (returned) return "pending"; // reached the paid page; the webhook is on its way
  const res = await callFn<{ paid?: boolean }>("payments", { action: "cancel_pending", order_id: orderId });
  return res.paid ? "paid" : "cancelled";
}
