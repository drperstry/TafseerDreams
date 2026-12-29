import { releaseUnpaidOrder, type PaymentOutcome } from "./cancel-order";
import { callFn } from "./supabase";

/**
 * After the Moyasar page: the server reads the invoice once (and activates the
 * order if it is paid). If the dreamer left without paying, release the order.
 */
export async function finishMoyasarPayment(orderId: string, returned: boolean): Promise<PaymentOutcome> {
  const { status } = await callFn<{ status: string }>("payments", { action: "sync_moyasar", order_id: orderId });
  if (status !== "pending_payment") return status === "cancelled" ? "cancelled" : "paid";
  if (returned) return "pending"; // reached the paid page; the webhook is on its way
  return releaseUnpaidOrder(orderId);
}
