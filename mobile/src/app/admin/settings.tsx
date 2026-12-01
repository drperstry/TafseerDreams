import { useEffect, useState } from "react";
import { Alert, Switch } from "react-native";
import { Button, Card, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { FEATURE_KEYS, featuresFromSettings, useFeatures, type Features } from "@/lib/features";
import { toLatinDigits } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

const fields = [
  ["commission_percent", "commission"],
  ["currency", "currency"],
  ["min_price_cents", "minPrice"],
  ["max_offers_per_day", "maxOffers"],
  ["default_sla_hours", "slaHours"],
  ["audio_retention_days", "audioRetention"],
  ["support_email", "supportEmail"],
  ["app_name", "appName"],
  ["bank_name", "bankName"],
  ["bank_account_name", "bankAccountName"],
  ["bank_iban", "IBAN"],
] as const;

export default function Settings() {
  const { refresh } = useFeatures();
  const [s, setS] = useState<Record<string, string>>({});
  const [features, setFeatures] = useState<Features>(featuresFromSettings(null));
  useEffect(() => {
    supabase.from("app_settings").select("*").eq("id", 1).single().then(({ data }) => {
      setS(Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)])));
      setFeatures(featuresFromSettings(data));
    });
  }, []);

  async function save() {
    if (s.currency == null) return; // settings not loaded yet
    const n = (v: string) => parseInt(toLatinDigits(v ?? ""), 10);
    const pct = parseFloat(toLatinDigits(s.commission_percent ?? "").replace(",", "."));
    if (!(pct >= 0 && pct <= 100)) return Alert.alert(t("error"), t("commission"));
    const grace = n(s.sla_grace_hours);
    if (!(grace >= 0 && grace <= 720)) return Alert.alert(t("error"), t("slaGraceHours"));
    // Allowed speed-tier hours, e.g. "6, 24, 48" (Arabic digits/commas accepted).
    const tierHours = [...new Set(toLatinDigits(s.speed_tier_hours ?? "").split(/[\s,،]+/).filter(Boolean).map((v) => parseInt(v, 10)))].sort((a, b) => a - b);
    if (!tierHours.length || tierHours.length > 6 || tierHours.some((h) => !(h >= 1 && h <= 168))) return Alert.alert(t("error"), t("speedTierHours"));
    const { error } = await supabase.from("app_settings").update({
      commission_percent: pct,
      currency: s.currency.toUpperCase(),
      min_price_cents: n(s.min_price_cents),
      max_offers_per_day: n(s.max_offers_per_day),
      default_sla_hours: n(s.default_sla_hours),
      audio_retention_days: n(s.audio_retention_days),
      support_email: s.support_email || null,
      app_name: s.app_name,
      bank_name: s.bank_name || null,
      bank_account_name: s.bank_account_name || null,
      bank_iban: s.bank_iban ? s.bank_iban.replace(/\s/g, "").toUpperCase() : null,
      sla_grace_hours: grace,
      speed_tier_hours: tierHours,
      bundle_refund_mode: s.bundle_refund_mode === "unused_only" ? "unused_only" : "full",
      ...Object.fromEntries(FEATURE_KEYS.map((k) => [`feature_${k}`, features[k]])),
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    if (!error) await refresh();
    Alert.alert(error ? t("error") : t("saved"), error?.message);
  }

  return (
    <Screen>
      <Txt bold size={18}>{t("features")}</Txt>
      <Txt muted size={13}>{t("featuresHint")}</Txt>
      <Card>
        {FEATURE_KEYS.map((k) => (
          <Row key={k} style={{ justifyContent: "space-between" }}>
            <Txt style={{ flex: 1 }}>{t(`feat_${k}`)}</Txt>
            <Switch value={features[k]} onValueChange={(v) => setFeatures({ ...features, [k]: v })}
              accessibilityLabel={t(`feat_${k}`)} />
          </Row>
        ))}
      </Card>
      <Txt bold size={18}>{t("settings")}</Txt>
      <Txt muted size={13}>{t("commissionHint")}</Txt>
      {fields.map(([key, label]) => (
        <Input key={key} label={label === "IBAN" ? "IBAN" : t(label)} value={s[key] ?? ""} onChangeText={(v) => setS({ ...s, [key]: v })}
          keyboardType={["currency", "support_email", "app_name", "bank_name", "bank_account_name", "bank_iban"].includes(key) ? "default" : "decimal-pad"} />
      ))}
      <Txt bold size={18}>{t("speedTiers")}</Txt>
      <Card>
        <Input label={t("speedTierHours")} value={s.speed_tier_hours ?? ""} keyboardType="numbers-and-punctuation"
          onChangeText={(v) => setS({ ...s, speed_tier_hours: v })} />
        <Txt muted size={13}>{t("speedTierHoursHint")}</Txt>
      </Card>
      <Txt bold size={18}>{t("refundPolicies")}</Txt>
      <Card>
        <Input label={t("slaGraceHours")} value={s.sla_grace_hours ?? ""} keyboardType="number-pad"
          onChangeText={(v) => setS({ ...s, sla_grace_hours: v })} />
        <Txt muted size={13}>{t("slaGraceHint")}</Txt>
        <Txt>{t("bundleRefundMode")}</Txt>
        <Row style={{ flexWrap: "wrap" }}>
          <Chip text={t("bundleRefundFull")} selected={s.bundle_refund_mode !== "unused_only"}
            onPress={() => setS({ ...s, bundle_refund_mode: "full" })} />
          <Chip text={t("bundleRefundUnused")} selected={s.bundle_refund_mode === "unused_only"}
            onPress={() => setS({ ...s, bundle_refund_mode: "unused_only" })} />
        </Row>
        <Txt muted size={13}>{t("bundleRefundHint")}</Txt>
      </Card>
      <Button title={t("save")} onPress={save} />
    </Screen>
  );
}
