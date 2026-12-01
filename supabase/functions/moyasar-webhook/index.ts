// Moyasar webhook (deploy with --no-verify-jwt). Receives account webhooks
// (payment_paid / payment_failed / payment_refunded, carrying secret_token) and
// the invoice callback_url (carrying ?token=). The shared secret must match
// MOYASAR_WEBHOOK_SECRET; after that the body is used only to find the invoice
// id, and the invoice is re-fetched from the Moyasar API with the secret key.
import { admin } from "../_shared/http.ts";
import { parseMoyasarEvent, safeEqual } from "../_shared/moyasar-core.ts";
import { loadMoyasarOrder, notifyAdmins, settleMoyasarOrder } from "../_shared/moyasar.ts";

const ok = () => new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const secret = Deno.env.get("MOYASAR_WEBHOOK_SECRET") ?? "";
  const body = await req.json().catch(() => null);
  const event = parseMoyasarEvent(body);
  const token = event?.secretToken ?? new URL(req.url).searchParams.get("token") ?? "";
  if (!secret || !safeEqual(token, secret)) return new Response("bad token", { status: 401 });
  if (!event || !event.invoiceId) return ok(); // webhook_verification, payments without an invoice, …

  const db = admin();
  const order = await loadMoyasarOrder(db, event.invoiceId);
  if (!order) return ok(); // not one of our order invoices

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
