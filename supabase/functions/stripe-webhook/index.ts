// Stripe webhook (deploy with --no-verify-jwt). Verifies signature.
import { admin } from "../_shared/http.ts";
import { cryptoProvider, stripe } from "../_shared/stripe.ts";
import { activateOrder } from "../_shared/orders.ts";

Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      raw, sig!, Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, cryptoProvider,
    );
  } catch (e) {
    return new Response(`bad signature: ${(e as Error).message}`, { status: 400 });
  }
  const db = admin();

  switch (event.type) {
    case "payment_intent.succeeded": {
      const orderId = (event.data.object as any).metadata?.order_id;
      if (orderId) await activateOrder(db, orderId);
      break;
    }
    case "payment_intent.payment_failed": {
      const orderId = (event.data.object as any).metadata?.order_id;
      if (orderId) await db.from("orders").update({ status: "cancelled" }).eq("id", orderId).eq("status", "pending_payment");
      break;
    }
    case "charge.dispute.created": {
      const pi = (event.data.object as any).payment_intent;
      const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
      await db.from("notifications").insert((admins ?? []).map((a) => ({
        user_id: a.id, title: "⚠️ اعتراض على عملية دفع", body: String(pi), data: { type: "dispute" },
      })));
      break;
    }
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
