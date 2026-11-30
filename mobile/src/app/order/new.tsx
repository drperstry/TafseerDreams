import { PlatformPay, usePlatformPay } from "@stripe/stripe-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Switch, View } from "react-native";
import { Button, Card, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { money } from "@/lib/format";
import { serviceKindLabel, t } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";
import { space } from "@/lib/theme";
import type { Service } from "@/lib/types";

export default function NewOrder() {
  const { serviceId, offerId } = useLocalSearchParams<{ serviceId: string; offerId?: string }>();
  const { isPlatformPaySupported, confirmPlatformPayPayment } = usePlatformPay();
  const [service, setService] = useState<(Service & { profiles: { display_name: string } }) | null>(null);
  const [dream, setDream] = useState("");
  const [gender, setGender] = useState<string>("");
  const [marital, setMarital] = useState<string>("");
  const [when, setWhen] = useState<string>("");
  const [anonymous, setAnonymous] = useState(true);
  const [payReady, setPayReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [discount, setDiscount] = useState(0);

  useEffect(() => {
    supabase.from("services").select("*, profiles!services_mofaser_id_fkey(display_name)").eq("id", serviceId).single()
      .then(({ data }) => setService(data as any));
    if (offerId) supabase.from("offers").select("discount_percent").eq("id", offerId).single()
      .then(({ data }) => setDiscount(data?.discount_percent ?? 0));
    isPlatformPaySupported(Platform.OS === "android" ? { googlePay: { testEnv: __DEV__ } } : undefined).then(setPayReady).catch(() => setPayReady(false));
  }, [serviceId, offerId, isPlatformPaySupported]);

  async function submit() {
    if (dream.trim().length < 10) return Alert.alert(t("writeDream"));
    setBusy(true);
    try {
      const res = await callFn<{ order_id: string; client_secret?: string; amount_cents?: number; currency?: string; free: boolean }>("payments", {
        action: "create_order",
        service_id: serviceId,
        offer_id: offerId || null,
        dream_text: dream,
        is_anonymous: anonymous,
        dreamer_context: { [t("dreamerGender")]: gender, [t("maritalStatus")]: marital, [t("dreamTime")]: when },
      });
      if (!res.free) {
        const label = `${service?.title ?? APP_NAME} — ${service?.profiles.display_name ?? ""}`;
        const amount = ((res.amount_cents ?? 0) / 100).toFixed(2);
        const { error } = await confirmPlatformPayPayment(res.client_secret!, Platform.OS === "ios"
          ? { applePay: { cartItems: [{ label, amount, paymentType: PlatformPay.PaymentType.Immediate }], merchantCountryCode: "SA", currencyCode: res.currency ?? "SAR" } }
          : { googlePay: { testEnv: __DEV__, merchantName: APP_NAME, merchantCountryCode: "SA", currencyCode: res.currency ?? "SAR" } });
        if (error) {
          await callFn("payments", { action: "cancel_pending", order_id: res.order_id }).catch(() => {});
          if (error.code !== "Canceled") Alert.alert(t("error"), error.message);
          return;
        }
      }
      Alert.alert(t("paymentDone"));
      router.replace("/orders");
    } catch (e: any) {
      Alert.alert(t("error"), e.message);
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
      <Txt muted size={12}>{t("disclaimer")}</Txt>
      <View style={{ gap: space(2), marginTop: space(2) }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt bold>{t("total")}</Txt>
          <Txt bold size={18}>{free ? "0" : money(total)}{discount ? ` 🎁 -${discount}%` : ""}</Txt>
        </Row>
        {free ? (
          <Button title={t("submitFree")} onPress={submit} loading={busy} />
        ) : (
          <Button title={Platform.OS === "ios" ? t("payApple") : t("payGoogle")}
            onPress={submit} loading={busy} disabled={!payReady} />
        )}
      </View>
    </Screen>
  );
}
