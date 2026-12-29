// Moyasar (Saudi payments: mada, Visa/Mastercard, Apple Pay, STC Pay) through
// hosted invoices. Basic auth with the secret key as the username.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";
import { activateOrder } from "./orders.ts";
import {
  callbackToken, evaluateInvoice, type MoyasarInvoice, type MoyasarPayment, refundableAmount, safeReturnUrl, toMoyasarAmount, withParams,
} from "./moyasar-core.ts";

const API = "https://api.moyasar.com/v1";

async function moyasar<T>(method: string, path: string, body?: unknown): Promise<T> {
  const key = Deno.env.get("MOYASAR_SECRET_KEY");
  if (!key) throw new HttpError(503, "moyasar not configured");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${btoa(`${key}:`)}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`moyasar ${method} ${path} ${res.status}: ${data?.message ?? data?.type ?? ""}`);
  return data as T;
}

export const fetchInvoice = (id: string) => moyasar<MoyasarInvoice>("GET", `/invoices/${encodeURIComponent(id)}`);

/** Creates the hosted invoice for a pending 'mada' order and stores its id on the order. */
export async function createMoyasarCheckout(
  db: SupabaseClient,
  order: { id: string; price_cents: number; currency: string },
  description: string,
  returnUrl: unknown,
): Promise<{ checkout_url: string }> {
  const amount = toMoyasarAmount(order.price_cents, order.currency);
  if (amount == null) {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id).eq("status", "pending_payment");
    throw new HttpError(409, "mada_unavailable");
  }
  const back = safeReturnUrl(returnUrl, `${Deno.env.get("APP_LINK_BASE") ?? "tafseer://"}orders`);
  const secret = Deno.env.get("MOYASAR_WEBHOOK_SECRET") ?? "";
  const callback = withParams(`${Deno.env.get("SUPABASE_URL")}/functions/v1/moyasar-webhook`, { order: order.id, token: await callbackToken(secret, order.id) });
  const invoice = await moyasar<MoyasarInvoice & { url: string }>("POST", "/invoices", {
    amount,
    currency: "SAR",
    description: description.slice(0, 250),
    callback_url: callback,
    success_url: withParams(back, { pay_order: order.id, moyasar: "success" }),
    back_url: withParams(back, { pay_order: order.id, moyasar: "back" }),
    // Expires before housekeeping cancels unpaid orders (2 hours), so a cancelled order can't be paid.
    expired_at: new Date(Date.now() + 110 * 60_000).toISOString(),
    metadata: { order_id: order.id },
  });
  const { error } = await db.from("orders").update({ provider_payment_id: invoice.id })
    .eq("id", order.id).is("provider_payment_id", null);
  if (error) throw error;
  return { checkout_url: invoice.url };
}

type Db = SupabaseClient;
type Order = {
  id: string; status: string; user_id: string; price_cents: number; currency: string;
  payment_provider: string | null; provider_payment_id: string | null;
};
const ORDER_COLS = "id, status, user_id, price_cents, currency, payment_provider, provider_payment_id";

/** The order of an invoice, or null when it is not ours. Throws on a database error so Moyasar retries. */
export async function loadMoyasarOrder(db: Db, invoiceId: string): Promise<Order | null> {
  const { data, error } = await db.from("orders").select(ORDER_COLS)
    .eq("payment_provider", "moyasar").eq("provider_payment_id", invoiceId).maybeSingle();
  if (error) throw new Error(`reading the order of invoice ${invoiceId} failed: ${error.message}`);
  return data as Order | null;
}

/**
 * Re-reads the invoice from Moyasar and acts on it: activates a pending order
 * that is fully paid, refunds a payment that arrived after the order was
 * cancelled. Idempotent (activate_order is; refunds check what was refunded).
 * Returns the order status afterwards; throws when it can't be read.
 */
export async function settleMoyasarOrder(db: Db, order: Order): Promise<string> {
  if (!order.provider_payment_id) return order.status;
  const invoice = await fetchInvoice(order.provider_payment_id);
  const verdict = evaluateInvoice(invoice, order);
  if (verdict.kind === "mismatch") {
    await notifyAdmins(db, "⚠️ دفعة لا تطابق الطلب", `${invoice.id} → ${order.id} (${verdict.reason})`, { type: "payment_mismatch", order_id: order.id });
    return order.status;
  }
  if (verdict.kind === "unpaid") return order.status;
  const payment = verdict.payment;

  let status = order.status;
  if (status === "pending_payment" && payment.status !== "refunded") {
    // Activation can lose a race with a cancel: refund below if it ended cancelled.
    status = await activateOrder(db, order.id);
    // The re-check failed: a cancelled order would keep the money, so let the caller retry.
    if (status === "unknown") throw new Error(`status of order ${order.id} after activation is unknown`);
    if (status !== "cancelled") return status;
  }
  if (status === "cancelled") {
    // Paid after the order expired or was cancelled: never keep money without delivering.
    const amount = refundableAmount(payment, order.price_cents);
    if (amount > 0) {
      await refundMoyasarPayment(payment.id, amount);
      await db.from("notifications").insert({
        user_id: order.user_id, title: "تم استرداد المبلغ",
        body: "انتهت صلاحية الطلب قبل اكتمال الدفع، وأعدنا لك المبلغ كاملاً",
        data: { type: "order", order_id: order.id },
      });
    }
  }
  return status;
}

export async function refundMoyasarPayment(paymentId: string, amount: number): Promise<void> {
  await moyasar<MoyasarPayment>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount });
}

/**
 * Refunds up to `amount` halalas of the order's invoice payment (partial for
 * bundle proration). Safe to retry: only what is still unrefunded is sent.
 */
export async function refundMoyasarOrder(invoiceId: string, amount: number): Promise<void> {
  const invoice = await fetchInvoice(invoiceId);
  const payment = (invoice.payments ?? []).find((p) => ["paid", "captured", "refunded"].includes(p.status));
  if (!payment) throw new Error(`moyasar invoice ${invoiceId} has no paid payment`);
  const alreadyRefunded = payment.refunded ?? 0;
  const left = refundableAmount(payment, amount - alreadyRefunded);
  if (left > 0) await refundMoyasarPayment(payment.id, left);
}

/** Best effort: an open invoice can no longer be paid. */
export async function cancelMoyasarInvoice(invoiceId: string): Promise<void> {
  await moyasar("PUT", `/invoices/${encodeURIComponent(invoiceId)}/cancel`).catch(() => {});
}

export async function notifyAdmins(db: Db, title: string, body: string, data: Record<string, unknown>) {
  const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
  if (admins?.length) await db.from("notifications").insert(admins.map((a) => ({ user_id: a.id, title, body, data })));
}
