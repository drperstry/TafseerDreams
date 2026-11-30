import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { Button, Input, Screen, Txt } from "@/components/ui";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

const fields = [
  ["commission_percent", "commission"],
  ["currency", "currency"],
  ["min_price_cents", "minPrice"],
  ["max_offers_per_day", "maxOffers"],
  ["default_sla_hours", "slaHours"],
  ["audio_retention_days", "audio retention (days)"],
  ["support_email", "support email"],
  ["app_name", "App name"],
] as const;

export default function Settings() {
  const [s, setS] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase.from("app_settings").select("*").eq("id", 1).single().then(({ data }) => {
      setS(Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)])));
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
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    Alert.alert(error ? t("error") : t("saved"), error?.message);
  }

  return (
    <Screen>
      <Txt muted size={13}>{t("commission")}: applies to new orders. Per-interpreter overrides are set in {t("users")}.</Txt>
      {fields.map(([key, label]) => (
        <Input key={key} label={(t as any)(label)} value={s[key] ?? ""} onChangeText={(v) => setS({ ...s, [key]: v })}
          keyboardType={["currency", "support_email", "app_name"].includes(key) ? "default" : "decimal-pad"} />
      ))}
      <Button title={t("save")} onPress={save} />
    </Screen>
  );
}
