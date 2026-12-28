import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Chip, Input, LoadError, Row, Screen, Txt, Toggle, IconText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { money, toLatinDigits } from "@/lib/format";
import { serviceKindLabel, t, type TKey, withinHoursLabel } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { Service, ServiceKind, ServiceTier } from "@/lib/types";

const blank = { kind: "text" as ServiceKind, title: "", description: "", price: "", sla: "24", minutes: "15", express: false, bundle: "1", tiers: {} as Record<number, string> };
const num = (v: string) => toLatinDigits(v).replace(",", ".");
const cents = (v: string) => Math.round(parseFloat(num(v) || "0") * 100);

export default function Services() {
  const { profile } = useAuth();
  const [list, setList] = useState<Service[]>([]);
  const [tiers, setTiers] = useState<ServiceTier[]>([]);
  const [tierHours, setTierHours] = useState<number[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const { features } = useFeatures();
  const kinds = (["text", "voice_call"] as ServiceKind[]).filter((k) => (k === "text" ? features.text_orders : features.voice_calls) || form.kind === k);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("services").select("*").eq("mofaser_id", profile!.id).order("created_at");
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    const rows = data as Service[];
    let own: ServiceTier[] = [];
    if (rows.length) {
      const { data: tr, error: tErr } = await supabase.from("service_tiers").select("*").in("service_id", rows.map((s) => s.id)).order("hours");
      // Without its tiers a service must not be editable: saving it would delete them.
      if (tErr) return setLoadError(dbErrorKey(tErr.message));
      own = tr as ServiceTier[];
    }
    setLoadError(null);
    setList(rows);
    setTiers(own);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // Admin-allowed tier hours (app_settings.speed_tier_hours, never empty), read once; a retry reads them if that failed.
  const loadTierHours = useCallback(() => {
    supabase.from("app_settings").select("speed_tier_hours").eq("id", 1).maybeSingle()
      .then(({ data }) => setTierHours(((data as { speed_tier_hours?: number[] } | null)?.speed_tier_hours ?? []).slice().sort((a, b) => a - b)));
  }, []);
  useEffect(() => { loadTierHours(); }, [loadTierHours]);
  const retry = () => { load(); if (!tierHours.length) loadTierHours(); };

  // Speed tiers: only paid single (non-bundle) text services (also enforced in SQL).
  const tierEligible = form.kind === "text" && cents(form.price) > 0 && (parseInt(num(form.bundle), 10) || 1) <= 1;
  const showTiers = features.speed_tiers && form.kind === "text" && tierHours.length > 0;

  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    const row = {
      mofaser_id: profile!.id,
      kind: form.kind,
      title: form.title.trim() || serviceKindLabel(form.kind),
      description: form.description.trim() || null,
      price_cents: cents(form.price),
      sla_hours: parseInt(num(form.sla), 10) || 24,
      call_minutes: form.kind === "voice_call" ? parseInt(num(form.minutes), 10) || 15 : null,
      is_express: form.express,
      bundle_size: form.kind === "text" ? Math.min(20, Math.max(1, parseInt(num(form.bundle), 10) || 1)) : 1,
    };
    setBusy(true);
    try {
      const { data, error } = editing
        ? await supabase.from("services").update(row).eq("id", editing).select("id").single()
        : await supabase.from("services").insert(row).select("id").single();
      if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
      if (features.speed_tiers) {
        const err = await saveTiers(data.id);
        if (err) return Alert.alert(t("error"), t(dbErrorKey(err)));
      }
      setForm(blank); setEditing(null); load();
    } finally {
      setBusy(false);
    }
  }

  /** Upsert priced tiers, delete emptied ones (or all, if the service can't have tiers). */
  async function saveTiers(serviceId: string): Promise<string | null> {
    if (tierEligible && !tierHours.length) return null; // hours not loaded, so no tier inputs: keep the saved tiers
    const keep = tierEligible
      ? tierHours.filter((h) => cents(form.tiers[h] ?? "") > 0).map((h) => ({ service_id: serviceId, hours: h, price_cents: cents(form.tiers[h]), active: true }))
      : [];
    let del = supabase.from("service_tiers").delete().eq("service_id", serviceId);
    if (keep.length) del = del.not("hours", "in", `(${keep.map((k) => k.hours).join(",")})`);
    const { error: dErr } = await del;
    if (dErr) return dErr.message;
    if (!keep.length) return null;
    const { error } = await supabase.from("service_tiers").upsert(keep, { onConflict: "service_id,hours" });
    return error?.message ?? null;
  }

  async function toggle(s: Service) {
    const { error } = await supabase.from("services").update({ active: !s.active }).eq("id", s.id);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }

  function edit(s: Service) {
    setEditing(s.id);
    const own = Object.fromEntries(tiers.filter((x) => x.service_id === s.id).map((x) => [x.hours, String(x.price_cents / 100)]));
    setForm({ kind: s.kind, title: s.title, description: s.description ?? "", price: String(s.price_cents / 100), sla: String(s.sla_hours), minutes: String(s.call_minutes ?? 15), express: s.is_express, bundle: String(s.bundle_size ?? 1), tiers: own });
  }

  return (
    <Screen onRefresh={retry}>
      <LoadError error={loadError} onRetry={retry} />
      {list.map((s) => {
        const own = tiers.filter((x) => x.service_id === s.id && x.active);
        return (
          <Card key={s.id} onPress={() => edit(s)}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt bold>{s.title}</Txt>
              <Toggle value={s.active} onValueChange={() => toggle(s)} accessibilityLabel={s.title} />
            </Row>
            <Txt muted size={13}>{serviceKindLabel(s.kind)} · {money(s.price_cents)} · {t("withinHours", { h: s.sla_hours })}{s.bundle_size > 1 ? ` · ${t("bundleOf", { n: s.bundle_size })}` : ""}</Txt>
            {features.speed_tiers && own.length ? (
              <Txt muted size={13}>{t("speedTiers")}: {own.map((x) => `${withinHoursLabel(x.hours)} ${money(x.price_cents)}`).join(" · ")}</Txt>
            ) : null}
          </Card>
        );
      })}
      <Txt bold size={18}>{editing ? t("save") : t("addService")}</Txt>
      <Row style={{ flexWrap: "wrap" }}>
        {kinds.map((k) => (
          <Chip key={k} text={serviceKindLabel(k)} selected={form.kind === k} onPress={() => setForm({ ...form, kind: k })} />
        ))}
      </Row>
      <Input label={t("title")} value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} />
      <Input label={t("description")} value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} multiline style={{ minHeight: 70 }} />
      <Input label={t("price")} value={form.price} onChangeText={(v) => setForm({ ...form, price: v })} keyboardType="decimal-pad" />
      <Input label={t("slaHours")} value={form.sla} onChangeText={(v) => setForm({ ...form, sla: v })} keyboardType="number-pad" />
      {form.kind === "voice_call" ? <Input label={t("callMinutes")} value={form.minutes} onChangeText={(v) => setForm({ ...form, minutes: v })} keyboardType="number-pad" /> : null}
      {features.express || form.express ? (
        <Row style={{ justifyContent: "space-between" }}>
          <IconText icon="flash-outline">{t("express")}</IconText>
          <Toggle value={form.express} onValueChange={(v) => setForm({ ...form, express: v })} accessibilityLabel={t("express")} />
        </Row>
      ) : null}
      {(features.bundles || form.bundle !== "1") && form.kind === "text" ? (
        <Input label={t("bundleSize")} value={form.bundle} onChangeText={(v) => setForm({ ...form, bundle: v })} keyboardType="number-pad" />
      ) : null}
      {showTiers ? (
        <Card>
          <Txt bold>{t("speedTiers")}</Txt>
          <Txt muted size={13}>{tierEligible ? t("speedTiersHint") : t("speedTiersOnlyText")}</Txt>
          {tierEligible ? tierHours.map((h) => (
            <Input key={h} label={t("speedTierPrice", { when: withinHoursLabel(h) })} value={form.tiers[h] ?? ""} keyboardType="decimal-pad"
              onChangeText={(v) => setForm({ ...form, tiers: { ...form.tiers, [h]: v } })} />
          )) : null}
        </Card>
      ) : null}
      <Button title={t("save")} onPress={save} loading={busy} />
      {editing ? <Button title={t("cancel")} variant="ghost" onPress={() => { setEditing(null); setForm(blank); }} /> : null}
    </Screen>
  );
}
