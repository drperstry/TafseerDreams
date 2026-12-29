import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { stripe } from "./stripe.ts";
import { refundMoyasarOrder } from "./moyasar.ts";

/**
 * Refund (or cancel, when no money moved) an order. True when this call did it; false when there was
 * nothing to do: unknown, unpaid, already refunded or cancelled, or another refund holds the claim.
 */
export async function refundOrder(db: SupabaseClient, orderId: string, reason: string): Promise<boolean> {
  const { data: order, error: readError } = await db.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (readError) throw readError;
  if (!order || ["refunded", "cancelled", "pending_payment"].includes(order.status)) return false;

  // Whole price, or only the unused share of a bundle when the admin chose
  // app_settings.bundle_refund_mode = 'unused_only' (public.bundle_refund_cents).
  const { data: cents, error } = await db.rpc("bundle_refund_cents", { oid: orderId });
  if (error) throw error;
  const amount = Math.max(0, Math.min(order.price_cents, Number(cents ?? order.price_cents)));
  const partial = amount < order.price_cents;

  // Claim first, so a concurrent call (cron + admin, double click) can't pay out twice.
  const staleBefore = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: claim, error: claimError } = await db.from("orders").update({ refund_started_at: new Date().toISOString() })
    .eq("id", orderId).not("status", "in", "(refunded,cancelled,pending_payment)")
    .or(`refund_started_at.is.null,refund_started_at.lt.${staleBefore}`).select("id");
  if (claimError) throw claimError;
  if (!claim?.length) return false;

  // Bank transfers have no card processor: an admin must send the money back by hand.
  const moyasar = order.payment_provider === "moyasar" && !!order.provider_payment_id;
  const manual = amount > 0 && !order.payment_intent_id && !moyasar;
  try {
    if (amount > 0 && moyasar) {
      // Mada / Moyasar: refunds only what is still unrefunded, so a retry is safe.
      await refundMoyasarOrder(order.provider_payment_id, amount);
    } else if (amount > 0 && order.payment_intent_id) {
      // Like Moyasar: refund only what is still unrefunded, so a retry is safe even when the
      // prorated amount changed since the last attempt (a fixed idempotency key with a
      // different amount is rejected by Stripe and would leave the order stuck).
      const pi = await stripe.paymentIntents.retrieve(order.payment_intent_id);
      const prior = await stripe.refunds.list({ payment_intent: order.payment_intent_id, limit: 100 });
      const done = prior.data.filter((r) => r.status !== "failed" && r.status !== "canceled").reduce((n, r) => n + r.amount, 0);
      const left = amount - done;
      if (left > 0) {
        await stripe.refunds.create(
          {
            payment_intent: order.payment_intent_id,
            amount: left,
            // Only destination charges (Connect) have a transfer / application fee to reverse.
            reverse_transfer: !!pi.transfer_data, refund_application_fee: !!pi.application_fee_amount,
            metadata: { reason },
          },
          { idempotencyKey: `refund-${orderId}-${done}-${left}` },
        );
      }
    }
  } catch (e) {
    // Release the claim and queue it for the maintenance retry.
    await db.from("orders").update({ refund_started_at: null, status: "refund_pending" }).eq("id", orderId);
    throw e;
  }
  // Money is back: book it whatever the status moved to meanwhile (e.g. paid -> in_progress).
  // If this fails, the claim stays and a retry after 15 minutes sends no money twice.
  const { error: bookError } = await db.from("orders").update({ status: "refunded" }).eq("id", orderId);
  if (bookError) throw bookError;

  if (amount > 0) {
    const earnings = partial
      ? Math.round((order.mofaser_earnings_cents * amount) / order.price_cents)
      : order.mofaser_earnings_cents;
    await db.from("ledger_entries").insert({
      order_id: orderId, mofaser_id: order.mofaser_id, kind: "refund",
      amount_cents: earnings, currency: order.currency, note: reason,
    });
  }
  if (order.conversation_id) await db.from("conversations").update({ is_open: false }).eq("id", order.conversation_id);

  // Fixed Arabic texts: translated for English users by SQL notification triggers.
  let userTitle = "تم استرداد المبلغ";
  let userBody: string;
  if (order.price_cents === 0) {
    // Free or bundle-credit order: no money moved (a credit goes back to the bundle in SQL).
    userTitle = "تم إلغاء طلب";
    userBody = reason === "sla" ? "انتهت مهلة الرد" : "ألغت الإدارة الطلب";
  } else if (amount === 0) {
    userTitle = "تم إلغاء طلب";
    userBody = "استُخدمت الباقة بالكامل، فلا يوجد مبلغ متبقٍ للاسترداد";
  } else if (partial) {
    userBody = manual
      ? "سنعيد لك قيمة الأسئلة غير المستخدمة من باقتك بحوالة بنكية قريباً"
      : "أعدنا لك قيمة الأسئلة غير المستخدمة من باقتك";
  } else {
    userBody = manual ? "سنعيد لك قيمة الطلب كاملة بحوالة بنكية قريباً" : "أعدنا لك قيمة الطلب كاملة";
  }
  await db.from("notifications").insert([
    { user_id: order.user_id, title: userTitle, body: userBody, data: { type: "order", order_id: orderId } },
    { user_id: order.mofaser_id, title: "تم إلغاء طلب", body: reason === "sla" ? "انتهت مهلة الرد" : "ألغت الإدارة الطلب", data: { type: "order", order_id: orderId } },
  ]);
  if (manual) {
    const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
    if (admins?.length) {
      await db.from("notifications").insert(admins.map((a) => ({
        user_id: a.id, title: "⚠️ استرداد حوالة بنكية مطلوب",
        body: `${(amount / 100).toFixed(2)} ${order.currency}`,
        data: { type: "manual_refund", order_id: orderId, amount_cents: amount },
      })));
    }
  }
  return true;
}
