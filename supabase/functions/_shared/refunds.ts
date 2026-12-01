import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { stripe } from "./stripe.ts";
import { refundMoyasarOrder } from "./moyasar.ts";

export async function refundOrder(db: SupabaseClient, orderId: string, reason: string): Promise<void> {
  const { data: order } = await db.from("orders").select("*").eq("id", orderId).single();
  if (!order || ["refunded", "cancelled", "pending_payment"].includes(order.status)) return;

  // Whole price, or only the unused share of a bundle when the admin chose
  // app_settings.bundle_refund_mode = 'unused_only' (public.bundle_refund_cents).
  const { data: cents, error } = await db.rpc("bundle_refund_cents", { oid: orderId });
  if (error) throw error;
  const amount = Math.max(0, Math.min(order.price_cents, Number(cents ?? order.price_cents)));
  const partial = amount < order.price_cents;

  // Bank transfers have no card processor: an admin must send the money back by hand.
  const moyasar = order.payment_provider === "moyasar" && !!order.provider_payment_id;
  const manual = amount > 0 && !order.payment_intent_id && !moyasar;
  if (amount > 0 && moyasar) {
    // Mada / Moyasar: refunds only what is still unrefunded, so a retry is safe.
    await refundMoyasarOrder(order.provider_payment_id, amount);
  } else if (amount > 0 && order.payment_intent_id) {
    // Idempotent at Stripe, so a retry after a failure below is safe.
    await stripe.refunds.create(
      {
        payment_intent: order.payment_intent_id,
        ...(partial ? { amount } : {}),
        reverse_transfer: true, refund_application_fee: true, metadata: { reason },
      },
      { idempotencyKey: `refund-${orderId}` },
    );
  }
  // Claim the order so a concurrent call (cron + admin) can't book the refund twice.
  const { data: claimed } = await db.from("orders").update({ status: "refunded" })
    .eq("id", orderId).eq("status", order.status).select("id");
  if (!claimed?.length) return;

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
  if (order.price_cents > 0 && amount === 0) {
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
}
