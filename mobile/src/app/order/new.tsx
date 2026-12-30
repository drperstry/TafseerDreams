import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, View } from "react-native";
import { Button, Card, Chip, Empty, Input, Row, Screen, Txt, Toggle } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { APP_NAME } from "@/lib/config";
import { dbErrorKey } from "@/lib/db-errors";
import { dreamDraft } from "@/lib/dream-draft";
import { useFeatures } from "@/lib/features";
import { money } from "@/lib/format";
import { serviceKindLabel, t, withinHoursLabel } from "@/lib/i18n";
import { hostedReturnUrl, openHostedCheckout } from "@/lib/hosted-pay";
import { releaseUnpaidOrder, type PaymentOutcome } from "@/lib/cancel-order";
import { finishMoyasarPayment } from "@/lib/moyasar";
import { usePay } from "@/lib/pay";
import { callFn, supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Service, ServiceTier } from "@/lib/types";

type Candidate = Service & { profiles: { display_name: string } };

export default function NewOrder() {
  // reassign = id of an order refunded for missing its deadline: resend the same dream to another interpreter.
  const { serviceId: serviceParam, offerId, reassign } = useLocalSearchParams<{ serviceId?: string; offerId?: string; reassign?: string }>();
  const [picked, setPicked] = useState<string | null>(null);
  const serviceId = serviceParam || picked;
  const pay = usePay();
  const { features } = useFeatures();
  const c = useTheme();
  const uid = useAuth().session?.user.id;
  const [service, setService] = useState<(Service & { profiles: { display_name: string } }) | null>(null);
  const [dream, setDream] = useState("");
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  const [gender, setGender] = useState<string>("");
  const [marital, setMarital] = useState<string>("");
  const [when, setWhen] = useState<string>("");
  const [anonymous, setAnonymous] = useState(true);
  const [aiSummary, setAiSummary] = useState(false);
  const [payReady, setPayReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offerPercent, setOfferPercent] = useState(0);
  // The server refused the offer and the dreamer chose to go on at the full price.
  const [offerDropped, setOfferDropped] = useState(false);
  const discount = offerDropped ? 0 : offerPercent;
  const [method, setMethod] = useState<"wallet" | "card" | "bank_transfer" | "mada" | null>(null);
  const [credits, setCredits] = useState(0);
  const [useCredit, setUseCredit] = useState(true);
  const [tiers, setTiers] = useState<ServiceTier[]>([]);
  const [tier, setTier] = useState<number | null>(null);
  const [prevMofaser, setPrevMofaser] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);

  // Bring back an unsent dream (app closed, payment cancelled…). Reassign prefills its own text instead.
  useEffect(() => {
    if (reassign || !uid) return;
    let live = true;
    dreamDraft.load(uid).then((saved) => {
      if (!live) return;
      if (saved) { setDream((typed) => typed || saved); setRestored(true); }
      setDraftLoaded(true);
    });
    return () => { live = false; };
  }, [reassign, uid]);

  // Save on this device shortly after typing stops. Not before the load above, which would erase the draft.
  useEffect(() => {
    if (!draftLoaded || !uid) return;
    const id = setTimeout(() => dreamDraft.save(uid, dream), 400);
    return () => clearTimeout(id);
  }, [draftLoaded, uid, dream]);

  // Reassign: prefill the dream from the refunded order and list other interpreters (suggest_mofasers).
  useEffect(() => {
    if (!reassign) return;
    supabase.from("orders").select("dream_text, mofaser_id, is_anonymous").eq("id", reassign).maybeSingle().then(async ({ data: prev }) => {
      if (prev) { setDream(prev.dream_text); setAnonymous(prev.is_anonymous); setPrevMofaser(prev.mofaser_id); }
      const { data: s } = await supabase.rpc("suggest_mofasers", { lim: 10 });
      const ids = ((s as { id: string }[] | null) ?? []).map((r) => r.id).filter((id) => id !== prev?.mofaser_id);
      if (!ids.length) return setCandidates([]);
      const { data: svc } = await supabase.from("services").select("*, profiles!services_mofaser_id_fkey(display_name)")
        .in("mofaser_id", ids).eq("active", true).eq("kind", "text").order("price_cents");
      const list = (svc as Candidate[] | null) ?? [];
      setCandidates(list.sort((a, b) => ids.indexOf(a.mofaser_id) - ids.indexOf(b.mofaser_id)));
    });
  }, [reassign]);

  useEffect(() => {
    setTier(null);
    setTiers([]);
    setService(null);
    if (!serviceId) return;
    supabase.from("services").select("*, profiles!services_mofaser_id_fkey(display_name)").eq("id", serviceId).single()
      .then(({ data }) => setService(data as any));
    if (offerId) supabase.from("offers").select("discount_percent").eq("id", offerId).single()
      .then(({ data }) => setOfferPercent(data?.discount_percent ?? 0));
    pay.isSupported().then(setPayReady);
    // Prepaid bundle credits for this service (RLS: own rows only). One read when the screen opens.
    supabase.from("bundle_credits").select("remaining").eq("service_id", serviceId).eq("revoked", false)
      .gt("remaining", 0).gt("expires_at", new Date().toISOString())
      .then(({ data }) => setCredits((data ?? []).reduce((n, r: { remaining: number }) => n + r.remaining, 0)));
    // Speed tiers of this service, limited to the admin-allowed hours.
    Promise.all([
      supabase.from("service_tiers").select("*").eq("service_id", serviceId).eq("active", true).order("hours"),
      supabase.from("app_settings").select("speed_tier_hours").eq("id", 1).maybeSingle(),
    ]).then(([tr, st]) => {
      const allowed = (st.data as { speed_tier_hours?: number[] } | null)?.speed_tier_hours ?? [];
      setTiers(((tr.data as ServiceTier[]) ?? []).filter((x) => allowed.includes(x.hours)));
    });
  }, [serviceId, offerId, pay.isSupported]);

  const methods: { key: "wallet" | "card" | "bank_transfer" | "mada"; label: string; icon?: keyof typeof Ionicons.glyphMap }[] = [
    ...(payReady ? [{ key: "wallet" as const, label: Platform.OS === "ios" ? "Apple Pay" : "Google Pay", icon: Platform.OS === "ios" ? "logo-apple" as const : "logo-google" as const }] : []),
    ...(pay.cardSupported ? [{ key: "card" as const, label: t("payCard"), icon: "card-outline" as const }] : []),
    ...(features.bank_transfer ? [{ key: "bank_transfer" as const, label: t("payBank"), icon: "business-outline" as const }] : []),
    // Moyasar hosted page: mada, Visa/Mastercard, Apple Pay, STC Pay (same flow on native and web).
    ...(features.mada ? [{ key: "mada" as const, label: t("payMada"), icon: "card-outline" as const }] : []),
  ];
  const withCredit = features.bundles && credits > 0 && useCredit;
  // Tiers: paid single text services only, never with a bundle credit (the server checks the same).
  const tierOptions = features.speed_tiers && service && service.kind === "text" && service.bundle_size <= 1 && service.price_cents > 0 && !withCredit ? tiers : [];
  const chosenTier = tierOptions.find((x) => x.hours === tier) ?? null;
  const chosen = methods.find((m) => m.key === method) ? method : methods[0]?.key ?? null;

  async function submit() {
    if (dream.trim().length < 10) return Alert.alert(t("writeDream"));
    setBusy(true);
    try {
      const returnUrl = chosen === "mada" ? hostedReturnUrl() : undefined;
      const res = await callFn<{ order_id: string; client_secret?: string; checkout_url?: string; amount_cents?: number; currency?: string; free: boolean; bank?: Record<string, string | null> }>("payments", {
        action: "create_order",
        use_credit: withCredit || undefined,
        method: chosen === "wallet" ? (Platform.OS === "ios" ? "apple_pay" : "google_pay") : chosen ?? "card",
        service_id: serviceId,
        tier_hours: chosenTier?.hours ?? null,
        offer_id: (!offerDropped && offerId) || null,
        dream_text: dream,
        is_anonymous: anonymous,
        ai_summary_opt_in: features.ai_summary && aiSummary,
        dreamer_context: { [t("dreamerGender")]: gender, [t("maritalStatus")]: marital, [t("dreamTime")]: when },
        return_url: returnUrl,
      });
      if (!res.free && chosen === "bank_transfer") {
        await dreamDraft.clear();
        router.replace({ pathname: "/order/bank", params: { orderId: res.order_id, amount: String(res.amount_cents ?? 0), currency: res.currency ?? "SAR", bank: JSON.stringify(res.bank ?? {}) } });
        return;
      }
      if (!res.free && chosen === "mada" && res.checkout_url) {
        const how = await openHostedCheckout(res.checkout_url, returnUrl!);
        if (how === "redirected") return; // web: the orders tab finishes on return
        const outcome = await finishMoyasarPayment(res.order_id, how === "returned");
        if (outcome === "cancelled") return;
        await dreamDraft.clear();
        Alert.alert(outcome === "paid" ? t("paymentDone") : t("payWebProcessing"));
        router.replace("/orders");
        return;
      }
      if (!res.free) {
        const label = `${service?.title ?? APP_NAME} — ${service?.profiles.display_name ?? ""}`;
        const req = { clientSecret: res.client_secret!, label, amountCents: res.amount_cents ?? 0, currency: res.currency ?? "SAR", orderId: res.order_id };
        const { error } = chosen === "card" ? await pay.confirmCard(req) : await pay.confirm(req);
        if (error) {
          const left = error.code === "Canceled";
          let outcome: PaymentOutcome;
          try {
            outcome = await releaseUnpaidOrder(res.order_id);
          } catch (e: any) {
            Alert.alert(t("error"), left ? t(dbErrorKey(e?.message)) : error.message);
            return;
          }
          if (outcome === "cancelled") {
            if (!left) Alert.alert(t("error"), error.message);
            return;
          }
          // The payment went through after all: never offer to pay again.
          await dreamDraft.clear();
          Alert.alert(outcome === "paid" ? t("paymentDone") : t("payWebProcessing"));
          router.replace("/orders");
          return;
        }
      }
      await dreamDraft.clear();
      Alert.alert(t("paymentDone"));
      router.replace("/orders");
    } catch (e: any) {
      const key = dbErrorKey(e?.message);
      if (key === "errOfferUnavailable" || key === "errOfferNotChecked") {
        // No order was made. Going on only shows the full price; the dreamer still presses pay.
        Alert.alert(t(key), t("offerContinueAsk"), [
          { text: t("cancel"), style: "cancel" },
          { text: t("offerContinue"), onPress: () => setOfferDropped(true) },
        ]);
        return;
      }
      Alert.alert(t("error"), t(key));
    } finally {
      setBusy(false);
    }
  }

  if (reassign && !serviceId) {
    return (
      <Screen>
        <Txt bold size={18}>{t("reassignOrder")}</Txt>
        <Txt muted>{t("reassignPick")}</Txt>
        {candidates === null ? <Txt muted>…</Txt> : candidates.length === 0 ? <Empty text={t("reassignNone")} /> : candidates.map((s) => (
          <Card key={s.id} onPress={() => setPicked(s.id)} accessibilityLabel={`${s.profiles.display_name} — ${s.title}`}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt bold style={{ flex: 1 }}>{s.profiles.display_name}</Txt>
              <Txt bold>{s.price_cents === 0 ? t("submitFree") : money(s.price_cents)}</Txt>
            </Row>
            <Txt muted size={13}>{s.title} · {withinHoursLabel(s.sla_hours)}{s.bundle_size > 1 ? ` · ${t("bundleOf", { n: s.bundle_size })}` : ""}</Txt>
          </Card>
        ))}
      </Screen>
    );
  }
  if (!service) return <Screen><Txt muted>…</Txt></Screen>;
  const free = service.price_cents === 0;
  const total = Math.round((chosenTier?.price_cents ?? service.price_cents) * (1 - discount / 100));
  const priceOf = (cents: number) => money(Math.round(cents * (1 - discount / 100)));

  return (
    <Screen>
      <Card>
        <Txt bold>{service.title}</Txt>
        <Txt muted size={13}>{service.profiles.display_name} · {serviceKindLabel(service.kind)} · {withinHoursLabel(chosenTier?.hours ?? service.sla_hours)}</Txt>
        {service.bundle_size > 1 && !withCredit ? (
          <Txt muted size={13}>{t("bundleOf", { n: service.bundle_size })} — {t("bundleHint", { n: service.bundle_size - 1 })}</Txt>
        ) : null}
        {reassign && !serviceParam ? (
          <Button title={t("changeInterpreter")} variant="ghost" onPress={() => setPicked(null)} />
        ) : null}
      </Card>
      {tierOptions.length ? (
        <View style={{ gap: space(1) }}>
          <Txt muted size={13}>{t("speedTiers")}</Txt>
          {/* Full price (after any offer) shown for every option before paying. */}
          <Row style={{ flexWrap: "wrap" }}>
            <Chip text={`${withinHoursLabel(service.sla_hours)} · ${priceOf(service.price_cents)}`} selected={!chosenTier} onPress={() => setTier(null)} />
            {tierOptions.map((x) => (
              <Chip key={x.hours} text={`${withinHoursLabel(x.hours)} · ${priceOf(x.price_cents)}`} selected={chosenTier?.hours === x.hours} onPress={() => setTier(x.hours)} />
            ))}
          </Row>
        </View>
      ) : null}
      <Input label={t("writeDream")} placeholder={t("dreamHint")} value={dream} onChangeText={setDream} multiline maxLength={6000} />
      {restored && dream ? (
        <Row style={{ justifyContent: "space-between" }}>
          <Txt muted size={13} style={{ flex: 1 }}>{t("draftRestored")}</Txt>
          <Button title={t("draftClear")} variant="ghost" onPress={() => { setDream(""); setRestored(false); }} />
        </Row>
      ) : null}
      <Txt muted size={13}>{t("dreamerGender")}</Txt>
      <Row>{[t("male"), t("female")].map((g) => <Chip key={g} text={g} selected={gender === g} onPress={() => setGender(g)} />)}</Row>
      <Txt muted size={13}>{t("maritalStatus")}</Txt>
      <Row>{[t("single"), t("married")].map((g) => <Chip key={g} text={g} selected={marital === g} onPress={() => setMarital(g)} />)}</Row>
      <Txt muted size={13}>{t("dreamTime")}</Txt>
      <Row>{[t("night"), t("dawn"), t("day")].map((g) => <Chip key={g} text={g} selected={when === g} onPress={() => setWhen(g)} />)}</Row>
      <Row style={{ justifyContent: "space-between" }}>
        <Txt>{t("anonymous")}</Txt>
        <Toggle value={anonymous} onValueChange={setAnonymous} />
      </Row>
      {features.ai_summary ? (
        <View style={{ gap: space(1) }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Row style={{ flex: 1 }}>
              <Ionicons name="document-text-outline" size={18} color={c.primary} accessibilityElementsHidden importantForAccessibility="no" />
              <Txt style={{ flex: 1 }}>{t("aiSummaryOptIn")}</Txt>
            </Row>
            <Toggle value={aiSummary} onValueChange={setAiSummary} accessibilityLabel={t("aiSummaryOptIn")} accessibilityHint={t("aiSummaryPrivacy")} />
          </Row>
          <Txt muted size={12}>{t("aiSummaryPrivacy")}</Txt>
        </View>
      ) : null}
      <Txt muted size={12}>{t("disclaimer")}</Txt>
      {features.bundles && credits > 0 ? (
        <Row style={{ justifyContent: "space-between" }}>
          <Txt style={{ flex: 1 }}>{t("useBundleCredit", { n: credits })}</Txt>
          <Toggle value={useCredit} onValueChange={setUseCredit} accessibilityLabel={t("useBundleCredit", { n: credits })} />
        </Row>
      ) : null}
      <View style={{ gap: space(2), marginTop: space(2) }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt bold>{t("total")}</Txt>
          <Txt bold size={18}>{free || withCredit ? "0" : money(total)}{discount && !withCredit ? `  −${discount}%` : ""}</Txt>
        </Row>
        {!features.new_orders ? (
          <Txt muted>{t("newOrdersPaused")}</Txt>
        ) : withCredit ? (
          <Button title={t("submitWithCredit")} onPress={submit} loading={busy} />
        ) : free ? (
          <Button title={t("submitFree")} onPress={submit} loading={busy} />
        ) : methods.length === 0 ? (
          <Txt muted>{t("payInApp")}</Txt>
        ) : (
          <>
            <Txt muted size={13}>{t("paymentMethod")}</Txt>
            <Row style={{ flexWrap: "wrap" }}>
              {methods.map((m) => <Chip key={m.key} text={m.label} icon={m.icon} selected={chosen === m.key} onPress={() => setMethod(m.key)} />)}
            </Row>
            <Button title={chosen === "wallet" ? pay.buttonTitle : chosen === "card" ? t("payCardButton") : chosen === "mada" ? t("payMadaButton") : t("payBankButton")}
              onPress={submit} loading={busy} disabled={!chosen} />
          </>
        )}
      </View>
    </Screen>
  );
}
