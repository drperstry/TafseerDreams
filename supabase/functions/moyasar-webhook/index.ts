// Moyasar webhook (deploy with --no-verify-jwt). Receives account webhooks
// (payment_paid / payment_failed / payment_refunded, carrying secret_token) and
// the invoice callback_url (carrying ?order=&token=, an HMAC of the order id). Account
// webhooks must carry MOYASAR_WEBHOOK_SECRET; callbacks a token valid for that order. After that the body is used only to find the invoice
// id, and the invoice is re-fetched from the Moyasar API with the secret key.
import { admin } from "../_shared/http.ts";
import { callbackToken, parseMoyasarEvent, safeEqual } from "../_shared/moyasar-core.ts";
import { loadMoyasarOrder, notifyAdmins, settleMoyasarOrder } from "../_shared/moyasar.ts";

const ok = () => new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const secret = Deno.env.get("MOYASAR_WEBHOOK_SECRET") ?? "";
  const body = await req.json().catch(() => null);
  const event = parseMoyasarEvent(body);
  if (!secret) return new Response("not configured", { status: 503 });
  const params = new URL(req.url).searchParams;
  const callbackOrder = params.get("order") ?? "";
  let authed = false;
  if (event?.secretToken) authed = safeEqual(event.secretToken, secret); // account webhook
  else if (callbackOrder) authed = safeEqual(params.get("token") ?? "", await callbackToken(secret, callbackOrder)); // invoice callback
  if (!authed) return new Response("bad token", { status: 401 });
  if (!event || !event.invoiceId) return ok(); // webhook_verification, payments without an invoice, …

  const db = admin();
  const order = await loadMoyasarOrder(db, event.invoiceId);
  if (!order) return ok(); // not one of our order invoices
  // A callback token is only valid for its own order.
  if (!event.secretToken && order.id !== callbackOrder) return new Response("bad token", { status: 401 });

  switch (event.type) {
    case "payment_paid":
    case "invoice_callback":
      // Throws on failure so Moyasar retries.
      await settleMoyasarOrder(db, order);
      break;
    case "payment_failed":
      // A failed attempt is not final: the dreamer can try again on the same invoice.
      break;
    case "payment_refunded":
      // Our own refunds mark the order refunded right after; a refund on a live order
      // most likely came from the Moyasar dashboard, so admins should check it.
      if (!["refunded", "refund_pending", "cancelled", "pending_payment"].includes(order.status)) {
        await notifyAdmins(db, "⚠️ استرداد من لوحة ميسر", `${event.invoiceId} → ${order.id}`, { type: "manual_refund", order_id: order.id });
      }
      break;
  }
  return ok();
});
