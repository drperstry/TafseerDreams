import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Chip, Input, LoadError, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { toLatinDigits } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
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
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("app_settings").select("*").eq("id", 1).single();
    if (error) return setLoadError(dbErrorKey(error.message));
    setLoadError(null);
    setS(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v == null ? "" : String(v)])));
  }, []);
  useEffect(() => { load(); }, [load]);

  const [busy, setBusy] = useState(false);
  async function save() {
    if (s.currency == null || busy) return; // settings not loaded yet / already saving
    const n = (v: string) => parseInt(toLatinDigits(v ?? ""), 10);
    const pct = parseFloat(toLatinDigits(s.commission_percent ?? "").replace(",", "."));
    if (!(pct >= 0 && pct <= 100)) return Alert.alert(t("error"), t("commission"));
    const grace = n(s.sla_grace_hours);
    if (!(grace >= 0 && grace <= 720)) return Alert.alert(t("error"), t("slaGraceHours"));
    // Allowed speed-tier hours, e.g. "6, 24, 48" (Arabic digits/commas accepted).
    const tierHours = [...new Set(toLatinDigits(s.speed_tier_hours ?? "").split(/[\s,،]+/).filter(Boolean).map((v) => parseInt(v, 10)))].sort((a, b) => a - b);
    if (!tierHours.length || tierHours.length > 6 || tierHours.some((h) => !(h >= 1 && h <= 168))) return Alert.alert(t("error"), t("speedTierHours"));
    setBusy(true);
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
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    setBusy(false);
    if (!error) await refresh();
    Alert.alert(error ? t("error") : t("saved"), error ? t(dbErrorKey(error.message)) : undefined);
  }

  return (
    <Screen>
      {/* Feature switches live on their own screen and apply one at a time (no stale overwrite here). */}
      <Card onPress={() => router.push("/admin/features")} accessibilityLabel={t("featuresTitle")}>
        <Txt bold>{t("featuresTitle")}</Txt>
        <Txt muted size={13}>{t("featuresHint")}</Txt>
      </Card>
      <Txt bold size={18}>{t("settings")}</Txt>
      {s.currency == null ? (loadError ? <LoadError error={loadError} onRetry={load} /> : <Txt muted>…</Txt>) : (<>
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
      <Button title={t("save")} onPress={save} loading={busy} />
      </>)}
    </Screen>
  );
}
