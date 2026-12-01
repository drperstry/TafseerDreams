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
      raw, sig ?? "", Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, cryptoProvider,
    );
  } catch {
    return new Response("bad signature", { status: 400 });
  }
  const db = admin();

  switch (event.type) {
    case "payment_intent.succeeded": {
      const pi = event.data.object as any;
      const orderId = pi.metadata?.order_id;
      if (!orderId) break;
      const { data: order } = await db.from("orders")
        .select("id, status, user_id, price_cents, currency, payment_intent_id").eq("id", orderId).maybeSingle();
      // Only the PaymentIntent we created for this order, for the full amount, can activate it.
      if (!order || order.payment_intent_id !== pi.id
        || pi.amount_received < order.price_cents
        || String(pi.currency).toLowerCase() !== String(order.currency).toLowerCase()) {
        await notifyAdmins(db, "⚠️ دفعة لا تطابق الطلب", `${pi.id} → ${orderId}`, { type: "payment_mismatch", order_id: orderId });
        break;
      }
      // Activation can lose a race with a cancel: re-check the status it ended with.
      const status = order.status === "pending_payment" ? await activateOrder(db, orderId) : order.status;
      if (status === "cancelled") {
        // Paid after the order expired or was cancelled: never keep money without delivering.
        await stripe.refunds.create(
          { payment_intent: pi.id, reverse_transfer: !!pi.transfer_data, refund_application_fee: !!pi.application_fee_amount, metadata: { reason: "late_payment" } },
          { idempotencyKey: `late-refund-${pi.id}` },
        );
        await db.from("notifications").insert({
          user_id: order.user_id, title: "تم استرداد المبلغ",
          body: "انتهت صلاحية الطلب قبل اكتمال الدفع، وأعدنا لك المبلغ كاملاً",
          data: { type: "order", order_id: orderId },
        });
      }
      break;
    }
    case "payment_intent.canceled": {
      // A failed attempt is not final (the user can retry); only a cancelled intent ends the order.
      const pi = event.data.object as any;
      const orderId = pi.metadata?.order_id;
      if (orderId) {
        await db.from("orders").update({ status: "cancelled" })
          .eq("id", orderId).eq("payment_intent_id", pi.id).eq("status", "pending_payment");
      }
      break;
    }
    case "charge.dispute.created": {
      const pi = (event.data.object as any).payment_intent;
      await notifyAdmins(db, "⚠️ اعتراض على عملية دفع", String(pi), { type: "dispute" });
      break;
    }
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});

async function notifyAdmins(db: ReturnType<typeof admin>, title: string, body: string, data: Record<string, unknown>) {
  const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
  if (admins?.length) await db.from("notifications").insert(admins.map((a) => ({ user_id: a.id, title, body, data })));
}
