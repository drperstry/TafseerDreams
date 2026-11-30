import { useEffect, useState } from "react";
import { Alert, Switch } from "react-native";
import { Button, Card, Input, Row, Screen, Txt } from "@/components/ui";
import { FEATURE_KEYS, featuresFromSettings, useFeatures, type Features } from "@/lib/features";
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
    const pct = parseFloat(s.commission_percent);
    if (!(pct >= 0 && pct <= 100)) return Alert.alert(t("error"), t("commission"));
    const { error } = await supabase.from("app_settings").update({
      commission_percent: pct,
      currency: s.currency.toUpperCase(),
      min_price_cents: parseInt(s.min_price_cents, 10),
      max_offers_per_day: parseInt(s.max_offers_per_day, 10),
      default_sla_hours: parseInt(s.default_sla_hours, 10),
      audio_retention_days: parseInt(s.audio_retention_days, 10),
      support_email: s.support_email || null,
      app_name: s.app_name,
      bank_name: s.bank_name || null,
      bank_account_name: s.bank_account_name || null,
      bank_iban: s.bank_iban ? s.bank_iban.replace(/\s/g, "").toUpperCase() : null,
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
      <Button title={t("save")} onPress={save} />
    </Screen>
  );
}
