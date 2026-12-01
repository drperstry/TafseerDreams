import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Switch, View } from "react-native";
import { Button, Card, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { useFeatures } from "@/lib/features";
import { money } from "@/lib/format";
import { serviceKindLabel, t } from "@/lib/i18n";
import { hostedReturnUrl, openHostedCheckout } from "@/lib/hosted-pay";
import { finishMoyasarPayment } from "@/lib/moyasar";
import { usePay } from "@/lib/pay";
import { callFn, supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Service } from "@/lib/types";

export default function NewOrder() {
  const { serviceId, offerId } = useLocalSearchParams<{ serviceId: string; offerId?: string }>();
  const pay = usePay();
  const { features } = useFeatures();
  const c = useTheme();
  const [service, setService] = useState<(Service & { profiles: { display_name: string } }) | null>(null);
  const [dream, setDream] = useState("");
  const [gender, setGender] = useState<string>("");
  const [marital, setMarital] = useState<string>("");
  const [when, setWhen] = useState<string>("");
  const [anonymous, setAnonymous] = useState(true);
  const [aiSummary, setAiSummary] = useState(false);
  const [payReady, setPayReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [method, setMethod] = useState<"wallet" | "card" | "bank_transfer" | "mada" | null>(null);
  const [credits, setCredits] = useState(0);
  const [useCredit, setUseCredit] = useState(true);

  useEffect(() => {
    supabase.from("services").select("*, profiles!services_mofaser_id_fkey(display_name)").eq("id", serviceId).single()
      .then(({ data }) => setService(data as any));
    if (offerId) supabase.from("offers").select("discount_percent").eq("id", offerId).single()
      .then(({ data }) => setDiscount(data?.discount_percent ?? 0));
    pay.isSupported().then(setPayReady);
    // Prepaid bundle credits for this service (RLS: own rows only). One read when the screen opens.
    supabase.from("bundle_credits").select("remaining").eq("service_id", serviceId).eq("revoked", false)
      .gt("remaining", 0).gt("expires_at", new Date().toISOString())
      .then(({ data }) => setCredits((data ?? []).reduce((n, r: { remaining: number }) => n + r.remaining, 0)));
  }, [serviceId, offerId, pay.isSupported]);

  const methods: { key: "wallet" | "card" | "bank_transfer" | "mada"; label: string; icon?: keyof typeof Ionicons.glyphMap }[] = [
    ...(payReady ? [{ key: "wallet" as const, label: Platform.OS === "ios" ? " Apple Pay" : "Google Pay" }] : []),
    ...(pay.cardSupported ? [{ key: "card" as const, label: `💳 ${t("payCard")}` }] : []),
    ...(features.bank_transfer ? [{ key: "bank_transfer" as const, label: `🏦 ${t("payBank")}` }] : []),
    // Moyasar hosted page: mada, Visa/Mastercard, Apple Pay, STC Pay (same flow on native and web).
    ...(features.mada ? [{ key: "mada" as const, label: t("payMada"), icon: "card-outline" as const }] : []),
  ];
  const withCredit = features.bundles && credits > 0 && useCredit;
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
        offer_id: offerId || null,
        dream_text: dream,
        is_anonymous: anonymous,
        ai_summary_opt_in: features.ai_summary && aiSummary,
        dreamer_context: { [t("dreamerGender")]: gender, [t("maritalStatus")]: marital, [t("dreamTime")]: when },
        return_url: returnUrl,
      });
      if (!res.free && chosen === "bank_transfer") {
        router.replace({ pathname: "/order/bank", params: { orderId: res.order_id, amount: String(res.amount_cents ?? 0), currency: res.currency ?? "SAR", bank: JSON.stringify(res.bank ?? {}) } });
        return;
      }
      if (!res.free && chosen === "mada" && res.checkout_url) {
        const how = await openHostedCheckout(res.checkout_url, returnUrl!);
        if (how === "redirected") return; // web: the orders tab finishes on return
        const outcome = await finishMoyasarPayment(res.order_id, how === "returned");
        if (outcome === "cancelled") return;
        Alert.alert(outcome === "paid" ? t("paymentDone") : t("payWebProcessing"));
        router.replace("/orders");
        return;
      }
      if (!res.free) {
        const label = `${service?.title ?? APP_NAME} — ${service?.profiles.display_name ?? ""}`;
        const req = { clientSecret: res.client_secret!, label, amountCents: res.amount_cents ?? 0, currency: res.currency ?? "SAR", orderId: res.order_id };
        const { error } = chosen === "card" ? await pay.confirmCard(req) : await pay.confirm(req);
        if (error) {
          await callFn("payments", { action: "cancel_pending", order_id: res.order_id }).catch(() => {});
          if (error.code !== "Canceled") Alert.alert(t("error"), error.message);
          return;
        }
      }
      Alert.alert(t("paymentDone"));
      router.replace("/orders");
    } catch (e: any) {
      Alert.alert(t("error"), e.message === "free_quota_reached" ? t("freeQuotaReached")
        : e.message === "no_bundle_credit" ? t("noBundleCredit")
        : e.message === "mada_unavailable" ? t("madaUnavailable") : e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!service) return <Screen><Txt muted>…</Txt></Screen>;
  const free = service.price_cents === 0;
  const total = Math.round(service.price_cents * (1 - discount / 100));

  return (
    <Screen>
      <Card>
        <Txt bold>{service.title}</Txt>
        <Txt muted size={13}>{service.profiles.display_name} · {serviceKindLabel(service.kind)} · {t("withinHours", { h: service.sla_hours })}</Txt>
        {service.bundle_size > 1 && !withCredit ? (
          <Txt muted size={13}>{t("bundleOf", { n: service.bundle_size })} — {t("bundleHint", { n: service.bundle_size - 1 })}</Txt>
        ) : null}
      </Card>
      <Input label={t("writeDream")} placeholder={t("dreamHint")} value={dream} onChangeText={setDream} multiline maxLength={6000} />
      <Txt muted size={13}>{t("dreamerGender")}</Txt>
      <Row>{[t("male"), t("female")].map((g) => <Chip key={g} text={g} selected={gender === g} onPress={() => setGender(g)} />)}</Row>
      <Txt muted size={13}>{t("maritalStatus")}</Txt>
      <Row>{[t("single"), t("married")].map((g) => <Chip key={g} text={g} selected={marital === g} onPress={() => setMarital(g)} />)}</Row>
      <Txt muted size={13}>{t("dreamTime")}</Txt>
      <Row>{[t("night"), t("dawn"), t("day")].map((g) => <Chip key={g} text={g} selected={when === g} onPress={() => setWhen(g)} />)}</Row>
      <Row style={{ justifyContent: "space-between" }}>
        <Txt>{t("anonymous")}</Txt>
        <Switch value={anonymous} onValueChange={setAnonymous} />
      </Row>
      {features.ai_summary ? (
        <View style={{ gap: space(1) }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Row style={{ flex: 1 }}>
              <Ionicons name="sparkles-outline" size={18} color={c.primary} accessibilityElementsHidden importantForAccessibility="no" />
              <Txt style={{ flex: 1 }}>{t("aiSummaryOptIn")}</Txt>
            </Row>
            <Switch value={aiSummary} onValueChange={setAiSummary} accessibilityLabel={t("aiSummaryOptIn")} accessibilityHint={t("aiSummaryPrivacy")} />
          </Row>
          <Txt muted size={12}>{t("aiSummaryPrivacy")}</Txt>
        </View>
      ) : null}
      <Txt muted size={12}>{t("disclaimer")}</Txt>
      {features.bundles && credits > 0 ? (
        <Row style={{ justifyContent: "space-between" }}>
          <Txt style={{ flex: 1 }}>{t("useBundleCredit", { n: credits })}</Txt>
          <Switch value={useCredit} onValueChange={setUseCredit} accessibilityLabel={t("useBundleCredit", { n: credits })} />
        </Row>
      ) : null}
      <View style={{ gap: space(2), marginTop: space(2) }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt bold>{t("total")}</Txt>
          <Txt bold size={18}>{free || withCredit ? "0" : money(total)}{discount && !withCredit ? ` 🎁 -${discount}%` : ""}</Txt>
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
