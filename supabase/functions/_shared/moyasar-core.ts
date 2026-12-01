// Pure Moyasar helpers (no Deno / network), unit-tested with vitest.

/** Moyasar's smallest accepted invoice amount: 1.00 SAR. */
export const MOYASAR_MIN_AMOUNT = 100;

/**
 * Order prices are stored in the currency's minor unit (cents), which for SAR
 * is the halala Moyasar expects. Returns null when Moyasar can't take it.
 */
export function toMoyasarAmount(priceCents: number, currency: string): number | null {
  if (String(currency).toUpperCase() !== "SAR") return null;
  if (!Number.isInteger(priceCents) || priceCents < MOYASAR_MIN_AMOUNT) return null;
  return priceCents;
}

/** Constant-time string comparison (length leaks only). */
/** Per-order token for the invoice callback URL (HMAC-SHA256 of the order id with the webhook
 *  secret), so the raw secret never appears in a URL that Moyasar stores or a gateway logs. */
export async function callbackToken(secret: string, orderId: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`moyasar-callback:${orderId}`)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * Where a webhook says to look. Two shapes reach the endpoint:
 *  - account webhooks: { id, type: "payment_paid" | ..., secret_token, data: <payment> }
 *  - the invoice callback_url: the invoice object itself ({ id, status, payments, ... }).
 * Only the invoice id is taken from the body; everything else is re-fetched.
 */
export function parseMoyasarEvent(body: unknown): { type: string; invoiceId: string | null; secretToken: string | null } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, any>;
  const secretToken = typeof b.secret_token === "string" ? b.secret_token : null;
  if (typeof b.type === "string") {
    const data = b.data && typeof b.data === "object" ? b.data : {};
    const invoiceId = typeof data.invoice_id === "string" && data.invoice_id ? data.invoice_id : null;
    return { type: b.type, invoiceId, secretToken };
  }
  if (typeof b.id === "string" && b.id && Array.isArray(b.payments)) {
    return { type: "invoice_callback", invoiceId: b.id, secretToken };
  }
  return null;
}

export interface MoyasarPayment {
  id: string;
  status: string;
  amount: number;
  currency: string;
  refunded?: number;
  invoice_id?: string | null;
}
export interface MoyasarInvoice {
  id: string;
  status: string;
  amount: number;
  currency: string;
  metadata?: Record<string, string> | null;
  payments?: MoyasarPayment[] | null;
}
export interface OrderForPayment {
  id: string;
  price_cents: number;
  currency: string;
  provider_payment_id: string | null;
}

export type InvoiceVerdict =
  | { kind: "paid"; payment: MoyasarPayment }
  | { kind: "unpaid" }
  | { kind: "mismatch"; reason: string };

/**
 * Decide from an invoice fetched from the Moyasar API (never from the webhook
 * body) whether it pays this order: same invoice id as stored on the order,
 * full amount and currency, matching metadata when present, and a paid payment
 * of the full amount.
 */
export function evaluateInvoice(invoice: MoyasarInvoice, order: OrderForPayment): InvoiceVerdict {
  if (!order.provider_payment_id || invoice.id !== order.provider_payment_id) return { kind: "mismatch", reason: "invoice id" };
  const orderId = invoice.metadata?.order_id;
  if (orderId != null && orderId !== order.id) return { kind: "mismatch", reason: "metadata order_id" };
  const cur = String(order.currency).toUpperCase();
  if (String(invoice.currency).toUpperCase() !== cur || invoice.amount !== order.price_cents) {
    return { kind: "mismatch", reason: "invoice amount" };
  }
  const payment = (invoice.payments ?? []).find((p) =>
    ["paid", "captured", "refunded"].includes(p.status)
    && (p.invoice_id == null || p.invoice_id === invoice.id)
    && String(p.currency).toUpperCase() === cur
    && p.amount >= order.price_cents
  );
  if (!payment) return { kind: "unpaid" };
  if (invoice.status !== "paid" && invoice.status !== "refunded" && payment.status !== "refunded") {
    // A paid payment always marks its invoice paid; anything else is inconsistent.
    return { kind: "mismatch", reason: `invoice status ${invoice.status}` };
  }
  return { kind: "paid", payment };
}

/** Halalas still refundable on a payment, capped at the wanted amount. */
export function refundableAmount(payment: MoyasarPayment, wanted: number): number {
  const left = Math.max(0, payment.amount - (payment.refunded ?? 0));
  return Math.max(0, Math.min(left, Math.floor(wanted)));
}

/** Only https (or the app scheme / Expo dev links / localhost) may be used as a return URL. */
export function safeReturnUrl(input: unknown, fallback: string): string {
  if (typeof input !== "string" || input.length > 500) return fallback;
  try {
    const u = new URL(input);
    const ok = u.protocol === "https:" || u.protocol === "tafseer:" || u.protocol === "exp:"
      || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname));
    return ok ? input : fallback;
  } catch {
    return fallback;
  }
}

/** Append query params to a URL that may already have some. */
export function withParams(url: string, params: Record<string, string>): string {
  const q = new URLSearchParams(params).toString();
  const hash = url.indexOf("#");
  const base = hash >= 0 ? url.slice(0, hash) : url;
  const frag = hash >= 0 ? url.slice(hash) : "";
  return `${base}${base.includes("?") ? "&" : "?"}${q}${frag}`;
}
