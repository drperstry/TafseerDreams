// Payments: create order + PaymentIntent (Apple Pay / Google Pay / card via
// Stripe) or a bank-transfer order (admin confirms), Stripe Connect onboarding
// for mofasers, admin refunds.
//
// App Store note: consultations are real-time person-to-person services
// (guideline 3.1.3(d)) so Apple Pay is allowed instead of In-App Purchase.
import { admin, HttpError, json, requireFeature, requireUser, serve } from "../_shared/http.ts";
import { computeCommission, isChargeable, resolveTierPrice } from "../_shared/pricing.ts";
import { stripe } from "../_shared/stripe.ts";
import { activateOrder } from "../_shared/orders.ts";
import { refundOrder } from "../_shared/refunds.ts";
import { cancelMoyasarInvoice, createMoyasarCheckout, settleMoyasarOrder } from "../_shared/moyasar.ts";

serve(async (req, body) => {
  const db = admin();
  const caller = await requireUser(req, db);

  switch (body.action) {
    case "create_order": {
      const { service_id, dream_text, dreamer_context, offer_id, is_anonymous } = body;
      // use_credit: pay with a prepaid bundle credit (SQL trigger orders_bundle_redeem takes one or rejects).
      const useCredit = body.use_credit === true;
      const method: string = ["apple_pay", "google_pay", "card", "bank_transfer", "mada"].includes(body.method) ? body.method : "apple_pay";
      if (useCredit) await requireFeature(db, "bundles");
      else if (method === "bank_transfer") await requireFeature(db, "bank_transfer");
      else if (method === "mada") await requireFeature(db, "mada");
      if (typeof dream_text !== "string" || dream_text.trim().length < 10) throw new HttpError(400, "dream_text too short");
      const context = cleanContext(dreamer_context);
      // Age gate (store compliance): the dreamer confirmed 18+ and the Terms once (accept_terms RPC).
      const { data: me } = await db.from("profiles").select("terms_accepted_at").eq("id", caller.user.id).single();
      if (!me?.terms_accepted_at) throw new HttpError(403, "terms_not_accepted");

      const { data: service } = await db.from("services")
        .select("*, profiles!services_mofaser_id_fkey(id, role, is_suspended, is_available, commission_override, stripe_account_id)")
        .eq("id", service_id).eq("active", true).single();
      const mofaser = service?.profiles;
      if (!service || !mofaser || mofaser.role !== "mofaser" || mofaser.is_suspended) throw new HttpError(404, "service unavailable");
      if (!mofaser.is_available) throw new HttpError(409, "mofaser is not accepting requests now");
      if (mofaser.id === caller.user.id) throw new HttpError(400, "cannot order your own service");
      await requireFeature(db, "new_orders");
      await requireFeature(db, service.kind === "voice_call" ? "voice_calls" : "text_orders");
      if (service.is_express) await requireFeature(db, "express");

      const { data: settings } = await db.from("app_settings").select("*").eq("id", 1).single();

      let discount: number | null = null;
      if (offer_id && !useCredit) {
        const { data: offer } = await db.from("offers").select("*").eq("id", offer_id).eq("mofaser_id", mofaser.id).single();
        if (offer && (!offer.expires_at || new Date(offer.expires_at) > new Date()) &&
            (!offer.service_id || offer.service_id === service.id)) discount = offer.discount_percent;
      }

      // Speed tier (6h/24h/48h…): price and deadline come from the tier row, never the client.
      // Only for paid single text services, not with a bundle credit (also enforced by SQL guard_order_tier).
      const wantTier = body.tier_hours == null || body.tier_hours === "" ? null : Number(body.tier_hours);
      let base: { priceCents: number; tierHours: number | null } = { priceCents: service.price_cents, tierHours: null };
      if (wantTier != null) {
        await requireFeature(db, "speed_tiers");
        const { data: tiers } = await db.from("service_tiers").select("hours, price_cents, active").eq("service_id", service.id);
        try {
          base = resolveTierPrice({
            service: { kind: service.kind, priceCents: service.price_cents, bundleSize: service.bundle_size ?? 1 },
            tiers: tiers ?? [],
            allowedHours: (settings.speed_tier_hours ?? []).map(Number),
            tierHours: wantTier,
            useCredit,
          });
        } catch {
          throw new HttpError(409, "tier_unavailable");
        }
      }

      const c = computeCommission({
        priceCents: base.priceCents,
        platformPercent: Number(settings.commission_percent),
        overridePercent: mofaser.commission_override == null ? null : Number(mofaser.commission_override),
        discountPercent: discount,
      });
      const free = useCredit || !isChargeable(c.priceCents, settings.currency);

      const { data: order, error } = await db.from("orders").insert({
        user_id: caller.user.id,
        mofaser_id: mofaser.id,
        service_id: service.id,
        service_kind: service.kind,
        dream_text: dream_text.trim().slice(0, 6000),
        dreamer_context: context,
        is_anonymous: is_anonymous !== false,
        // Dreamer agreed to send the dream text to an AI provider for a summary (SQL trigger orders_ai_summary).
        ai_summary_opt_in: body.ai_summary_opt_in === true,
        price_cents: free ? 0 : c.priceCents,
        currency: settings.currency,
        commission_percent: c.commissionPercent,
        commission_cents: free ? 0 : c.commissionCents,
        mofaser_earnings_cents: free ? 0 : c.mofaserEarningsCents,
        call_minutes: service.call_minutes,
        tier_hours: base.tierHours,
        payment_method: useCredit ? "credit" : free ? "free" : method,
      }).select("id").single();
      if (error?.message?.includes("no_bundle_credit")) throw new HttpError(409, "no_bundle_credit");
      // SQL trigger orders_free_quota caps free requests per interpreter per Makkah day.
      if (error?.message?.includes("free_quota_reached")) throw new HttpError(409, "free_quota_reached");
      if (error?.message?.includes("tier_unavailable")) throw new HttpError(409, "tier_unavailable");
      // SQL trigger orders_block: the dreamer and the interpreter blocked each other.
      if (error?.message?.includes("user_blocked")) throw new HttpError(403, "user_blocked");
      if (error) throw error;

      if (free) {
        await activateOrder(db, order.id);
        return json({ order_id: order.id, free: true });
      }

      if (method === "bank_transfer") {
        // No card processor: the dreamer transfers, then submit_bank_transfer(); an admin confirms.
        return json({
          order_id: order.id,
          free: false,
          amount_cents: c.priceCents,
          currency: settings.currency,
          bank: { name: settings.bank_name, account_name: settings.bank_account_name, iban: settings.bank_iban },
        });
      }

      if (method === "mada") {
        // Moyasar hosted invoice (mada, Visa/Mastercard, Apple Pay, STC Pay); moyasar-webhook activates.
        const checkout = await createMoyasarCheckout(db, { id: order.id, price_cents: c.priceCents, currency: settings.currency },
          service.title ?? "تفسير رؤيا", body.return_url);
        return json({ order_id: order.id, free: false, amount_cents: c.priceCents, currency: settings.currency, ...checkout });
      }

      // Destination charge when the mofaser finished Connect onboarding: Stripe
      // splits funds automatically (no manual payout work = lower ops cost).
      const intent = await stripe.paymentIntents.create({
        amount: c.priceCents,
        currency: settings.currency.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        metadata: { order_id: order.id },
        ...(mofaser.stripe_account_id
          ? { application_fee_amount: c.commissionCents, transfer_data: { destination: mofaser.stripe_account_id } }
          : {}),
      }, { idempotencyKey: `order-${order.id}` });

      await db.from("orders").update({ payment_intent_id: intent.id }).eq("id", order.id);
      return json({
        order_id: order.id,
        client_secret: intent.client_secret,
        amount_cents: c.priceCents,
        currency: settings.currency,
        free: false,
      });
    }

    case "connect_onboarding": {
      if (caller.profile.role !== "mofaser") throw new HttpError(403, "mofasers only");
      const { data: p } = await db.from("profiles").select("stripe_account_id").eq("id", caller.user.id).single();
      let accountId = p?.stripe_account_id;
      if (!accountId) {
        const acct = await stripe.accounts.create({
          type: "express",
          email: caller.user.email,
          capabilities: { transfers: { requested: true } },
          metadata: { user_id: caller.user.id },
        });
        accountId = acct.id;
        await db.from("profiles").update({ stripe_account_id: accountId }).eq("id", caller.user.id);
      }
      const base = Deno.env.get("APP_LINK_BASE") ?? "tafseer://";
      const link = await stripe.accountLinks.create({
        account: accountId,
        type: "account_onboarding",
        refresh_url: `${base}earnings?refresh=1`,
        return_url: `${base}earnings?done=1`,
      });
      return json({ url: link.url });
    }

    case "confirm_bank_transfer": {
      if (caller.profile.role !== "admin") throw new HttpError(403, "admin only");
      const { data: o } = await db.from("orders").select("id, user_id, status, payment_method").eq("id", body.order_id).single();
      if (!o || o.payment_method !== "bank_transfer" || o.status !== "pending_payment") throw new HttpError(409, "not a pending bank transfer");
      // A cancel (housekeeping, the dreamer) can win the row lock just before activation.
      const status = await activateOrder(db, o.id);
      if (status === "cancelled") throw new HttpError(409, "order was cancelled before the transfer was confirmed; refund it by hand");
      await db.from("notifications").insert({
        user_id: o.user_id, title: "تم تأكيد الحوالة", body: "وصلت حوالتك وأُرسلت رؤياك للمفسر", data: { type: "order", order_id: o.id },
      });
      await audit(db, caller.user.id, "order.bank_confirm", o.id);
      return json({ ok: true });
    }

    case "reject_bank_transfer": {
      if (caller.profile.role !== "admin") throw new HttpError(403, "admin only");
      const { data: rows } = await db.from("orders").update({ status: "cancelled" })
        .eq("id", body.order_id).eq("payment_method", "bank_transfer").eq("status", "pending_payment").select("user_id");
      if (rows?.length) {
        await db.from("notifications").insert({
          user_id: rows[0].user_id, title: "لم نستلم الحوالة", body: String(body.reason ?? "تواصل مع الدعم إن كنت حوّلت المبلغ").slice(0, 300),
          data: { type: "order", order_id: body.order_id },
        });
        await audit(db, caller.user.id, "order.bank_reject", String(body.order_id), { reason: body.reason ? String(body.reason).slice(0, 300) : null });
      }
      return json({ ok: true });
    }

    case "refund": {
      if (caller.profile.role !== "admin") throw new HttpError(403, "admin only");
      await refundOrder(db, body.order_id, body.reason ?? "admin");
      // refundOrder returns quietly when there was nothing to refund (already refunded, cancelled,
      // unpaid, or another refund holds the claim): only record refunds that happened.
      const { data: after } = await db.from("orders").select("status").eq("id", body.order_id).maybeSingle();
      if (after && ["refunded", "refund_pending"].includes(after.status)) {
        await audit(db, caller.user.id, "order.refund", String(body.order_id), { reason: body.reason ? String(body.reason).slice(0, 300) : null });
      }
      return json({ ok: true });
    }

    case "sync_moyasar": {
      // The dreamer came back from the Moyasar page: read the invoice once (no polling).
      const { data: o } = await db.from("orders")
        .select("id, status, user_id, price_cents, currency, payment_provider, provider_payment_id")
        .eq("id", body.order_id).eq("user_id", caller.user.id).eq("payment_provider", "moyasar").maybeSingle();
      if (!o) throw new HttpError(404, "order not found");
      return json({ status: await settleMoyasarOrder(db, o) });
    }

    case "cancel_pending": {
      const { data: mo } = await db.from("orders")
        .select("id, status, user_id, price_cents, currency, payment_provider, provider_payment_id")
        .eq("id", body.order_id).eq("user_id", caller.user.id).eq("payment_provider", "moyasar").maybeSingle();
      if (mo?.status === "pending_payment" && mo.provider_payment_id) {
        // Paid already (closed the page before the redirect)? Then activate instead of cancelling.
        if (await settleMoyasarOrder(db, mo) !== "pending_payment") return json({ ok: true, paid: true });
        await cancelMoyasarInvoice(mo.provider_payment_id);
      }
      const { data: rows } = await db.from("orders").update({ status: "cancelled" })
        .eq("id", body.order_id).eq("user_id", caller.user.id).eq("status", "pending_payment").select("payment_intent_id");
      const pi = rows?.[0]?.payment_intent_id;
      // Stop the intent too, so it can't be paid after the order is gone (a late payment is refunded by the webhook).
      if (pi) await stripe.paymentIntents.cancel(pi).catch(() => {});
      return json({ ok: true });
    }

    default:
      throw new HttpError(400, "unknown action");
  }
});

/** Optional dreamer details: a small flat object of short strings (shown to the interpreter). */
function cleanContext(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input).slice(0, 12)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      const value = String(v).trim().slice(0, 200);
      if (value) out[String(k).slice(0, 40)] = value;
    }
  }
  return out;
}

/** Admin action trail (public.admin_audit_log; service role writes it for money actions). */
async function audit(db: ReturnType<typeof admin>, adminId: string, action: string, orderId: string, details: Record<string, unknown> = {}) {
  await db.from("admin_audit_log").insert({ admin_id: adminId, action, target_type: "order", target_id: orderId, details })
    .then(() => {}, () => {});
}
