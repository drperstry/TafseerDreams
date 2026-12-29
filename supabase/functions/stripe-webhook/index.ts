// Stripe webhook (deploy with --no-verify-jwt). Verifies signature.
import { cardPaymentCanceled, cardPaymentSucceeded, notifyAdmins } from "../_shared/card-events.ts";
import { admin } from "../_shared/http.ts";
import { cryptoProvider, stripe } from "../_shared/stripe.ts";

Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      raw, sig ?? "", Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, cryptoProvider,
    );
  } catch {
    return new Response("bad signature", { status: 400 });
  }
  const db = admin();

  try {
    switch (event.type) {
      case "payment_intent.succeeded":
        await cardPaymentSucceeded(db, event.data.object);
        break;
      case "payment_intent.canceled":
        await cardPaymentCanceled(db, event.data.object);
        break;
      case "charge.dispute.created": {
        const pi = (event.data.object as any).payment_intent;
        await notifyAdmins(db, "⚠️ اعتراض على عملية دفع", String(pi), { type: "dispute" });
        break;
      }
    }
  } catch (e) {
    // Stripe sends the event again after a 500.
    console.error(`stripe event ${event.id} (${event.type}) failed:`, e);
    return new Response("temporary error", { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
