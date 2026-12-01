import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Switch } from "react-native";
import { Button, Card, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useFeatures } from "@/lib/features";
import { money, toLatinDigits } from "@/lib/format";
import { serviceKindLabel, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { Service, ServiceKind } from "@/lib/types";

const blank = { kind: "text" as ServiceKind, title: "", description: "", price: "", sla: "24", minutes: "15", express: false, bundle: "1" };

export default function Services() {
  const { profile } = useAuth();
  const [list, setList] = useState<Service[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const { features } = useFeatures();
  const kinds = (["text", "voice_call"] as ServiceKind[]).filter((k) => (k === "text" ? features.text_orders : features.voice_calls) || form.kind === k);

  const load = useCallback(async () => {
    const { data } = await supabase.from("services").select("*").eq("mofaser_id", profile!.id).order("created_at");
    setList((data as Service[]) ?? []);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    const num = (v: string) => toLatinDigits(v).replace(",", ".");
    const row = {
      mofaser_id: profile!.id,
      kind: form.kind,
      title: form.title.trim() || serviceKindLabel(form.kind),
      description: form.description.trim() || null,
      price_cents: Math.round(parseFloat(num(form.price) || "0") * 100),
      sla_hours: parseInt(num(form.sla), 10) || 24,
      call_minutes: form.kind === "voice_call" ? parseInt(num(form.minutes), 10) || 15 : null,
      is_express: form.express,
      bundle_size: form.kind === "text" ? Math.min(20, Math.max(1, parseInt(num(form.bundle), 10) || 1)) : 1,
    };
    setBusy(true);
    const { error } = editing
      ? await supabase.from("services").update(row).eq("id", editing)
      : await supabase.from("services").insert(row);
    setBusy(false);
    if (error) return Alert.alert(t("error"), error.message);
    setForm(blank); setEditing(null); load();
  }

  async function toggle(s: Service) {
    await supabase.from("services").update({ active: !s.active }).eq("id", s.id);
    load();
  }

  return (
    <Screen>
      {list.map((s) => (
        <Card key={s.id} onPress={() => { setEditing(s.id); setForm({ kind: s.kind, title: s.title, description: s.description ?? "", price: String(s.price_cents / 100), sla: String(s.sla_hours), minutes: String(s.call_minutes ?? 15), express: s.is_express, bundle: String(s.bundle_size ?? 1) }); }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>{s.title}</Txt>
            <Switch value={s.active} onValueChange={() => toggle(s)} />
          </Row>
          <Txt muted size={13}>{serviceKindLabel(s.kind)} · {money(s.price_cents)} · {t("withinHours", { h: s.sla_hours })}{s.bundle_size > 1 ? ` · ${t("bundleOf", { n: s.bundle_size })}` : ""}</Txt>
        </Card>
      ))}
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
          <Txt>⚡ {t("express")}</Txt>
          <Switch value={form.express} onValueChange={(v) => setForm({ ...form, express: v })} />
        </Row>
      ) : null}
      {(features.bundles || form.bundle !== "1") && form.kind === "text" ? (
        <Input label={t("bundleSize")} value={form.bundle} onChangeText={(v) => setForm({ ...form, bundle: v })} keyboardType="number-pad" />
      ) : null}
      <Button title={t("save")} onPress={save} loading={busy} />
      {editing ? <Button title={t("cancel")} variant="ghost" onPress={() => { setEditing(null); setForm(blank); }} /> : null}
    </Screen>
  );
}
