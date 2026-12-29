import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { Badge, Button, Card, Icon, IconText, LoadError, Loading, Row, Screen, Txt } from "@/components/ui";
import { AUDIT_LABEL, STATUS_TONE } from "@/lib/admin";
import { dbErrorKey } from "@/lib/db-errors";
import { dateTime, money } from "@/lib/format";
import { paymentMethodLabel, t, withinHoursLabel, type TKey } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

type Order = {
  id: string; status: string; created_at: string; paid_at: string | null; first_response_at: string | null; answered_at: string | null;
  completed_at: string | null; due_at: string | null; price_cents: number; commission_cents: number; mofaser_earnings_cents: number;
  currency: string; payment_method: string | null; payment_provider: string | null; tier_hours: number | null; service_kind: string;
  dream_text: string; is_anonymous: boolean; conversation_id: string | null; bank_sender_name: string | null; bank_reference: string | null;
  bank_submitted_at: string | null; refund_started_at: string | null; payment_intent_id: string | null; provider_payment_id: string | null;
  services: { title: string } | null; u: { id: string; display_name: string } | null; m: { id: string; display_name: string } | null;
};
type Audit = { id: number; action: string; created_at: string; details: Record<string, unknown>; admin: { display_name: string } | null };

const COLS = "id, status, created_at, paid_at, first_response_at, answered_at, completed_at, due_at, price_cents, commission_cents, " +
  "mofaser_earnings_cents, currency, payment_method, payment_provider, tier_hours, service_kind, dream_text, is_anonymous, conversation_id, " +
  "bank_sender_name, bank_reference, bank_submitted_at, refund_started_at, payment_intent_id, provider_payment_id, services(title), " +
  "u:profiles!orders_user_id_fkey(id, display_name), m:profiles!orders_mofaser_id_fkey(id, display_name)";

// Admin › Request detail: timeline, parties, money and the actions allowed in this status.
export default function AdminRequest() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [o, setO] = useState<Order | null>(null);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);

  const load = useCallback(async () => {
    const [ord, log] = await Promise.all([
      supabase.from("orders").select(COLS).eq("id", id).maybeSingle(),
      supabase.from("admin_audit_log").select("id, action, created_at, details, admin:profiles!admin_audit_log_admin_id_fkey(display_name)")
        .eq("target_type", "order").eq("target_id", id).order("created_at", { ascending: false }).limit(20),
    ]);
    if (ord.error && ord.error.code !== "22P02") { setLoadError(dbErrorKey(ord.error.message)); return; } // network/server error (22P02 = bad id): offer a retry, not "not found"
    setLoadError(ord.data && log.error ? dbErrorKey(log.error.message) : null);
    setO(ord.data as unknown as Order | null);
    setMissing(!ord.data);
    if (log.data) setAudit(log.data as unknown as Audit[]);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function run(key: string, fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(key);
    try { await fn(); }
    catch (e: any) { Alert.alert(t("error"), t(dbErrorKey(e?.message))); }
    // Also after a refusal: it usually means the order changed, so show its current state.
    try { await load(); }
    finally { setBusy(null); }
  }
  const action = (name: string, hours?: number) => run(name + (hours ?? ""), async () => {
    const { error } = await supabase.rpc("admin_order_action", { oid: id, action: name, hours: hours ?? null });
    if (error) throw error;
  });
  const confirm = (title: string, onYes: () => void, destructive = false) =>
    Alert.alert(title, t("reqConfirmBody"), [{ text: t("cancel"), style: "cancel" }, { text: t("confirm"), style: destructive ? "destructive" : "default", onPress: onYes }]);

  if (loadError && !o) return <Screen><LoadError error={loadError} onRetry={load} /></Screen>;
  if (missing) return <Screen><Txt muted>{t("reqNotFound")}</Txt></Screen>;
  if (!o) return <Loading />;

  const waiting = o.status === "paid" || o.status === "in_progress";
  const overdue = waiting && !!o.due_at && new Date(o.due_at) < new Date();
  const steps: [TKey, string | null][] = [
    ["reqCreated", o.created_at], ["reqPaid", o.paid_at], ["reqFirstReply", o.first_response_at],
    ["reqAnswered", o.answered_at], ["reqCompleted", o.completed_at],
  ];

  return (
    <Screen onRefresh={load}>
      <Stack.Screen options={{ title: `#${o.id.slice(0, 8)}` }} />
      <LoadError error={loadError} onRetry={load} />
      <Card>
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <Row gap={1.5}>
            <Badge text={t(`status_${o.status}` as any)} tone={STATUS_TONE[o.status] ?? "muted"} />
            {overdue ? <Badge text={t("reqTabOverdue")} tone="danger" /> : null}
          </Row>
          <Txt bold>{money(o.price_cents, o.currency)}</Txt>
        </Row>
        <Txt bold size={17}>{o.services?.title ?? "—"}{o.tier_hours ? ` · ${withinHoursLabel(o.tier_hours)}` : ""}</Txt>
        <IconText icon="person-outline" muted size={14}>{`${t("dreamer")}: ${o.u?.display_name ?? "—"}${o.is_anonymous ? ` (${t("anonymous")})` : ""}`}</IconText>
        <IconText icon="ribbon-outline" muted size={14}>{`${t("mofaser")}: ${o.m?.display_name ?? "—"}`}</IconText>
        <IconText icon="card-outline" muted size={14}>
          {`${t("reqPayment")}: ${paymentMethodLabel(o.payment_method)} · ${t("commissionAmount")}: ${money(o.commission_cents, o.currency)} · ${t("reqEarnings")}: ${money(o.mofaser_earnings_cents, o.currency)}`}
        </IconText>
        {o.due_at && waiting ? <IconText icon="time-outline" size={14} color={overdue ? c.danger : c.text}>{`${t("reqDue")}: ${dateTime(o.due_at)}`}</IconText> : null}
      </Card>

      <Card>
        <Txt bold>{t("reqTimeline")}</Txt>
        {steps.map(([label, at]) => (
          <Row key={label} gap={2}>
            <Icon name={at ? "checkmark-circle" : "ellipse-outline"} size={18} color={at ? c.success : c.muted} />
            <Txt style={{ flex: 1 }} muted={!at}>{t(label)}</Txt>
            <Txt muted size={12}>{at ? dateTime(at) : "—"}</Txt>
          </Row>
        ))}
        {o.refund_started_at ? <IconText icon="return-down-back-outline" size={13} muted>{`${t("reqRefundStarted")}: ${dateTime(o.refund_started_at)}`}</IconText> : null}
      </Card>

      <Card>
        <Txt bold>{t("theDream")}</Txt>
        <Txt selectable style={{ lineHeight: 24 }}>{o.dream_text}</Txt>
      </Card>

      {o.payment_method === "bank_transfer" && o.status === "pending_payment" ? (
        <Card>
          <IconText icon="business-outline" bold>{t("payBank")}</IconText>
          <Txt size={13}>{`${t("bankSenderName")}: ${o.bank_sender_name ?? "—"}`}</Txt>
          <Txt size={13}>{`${t("bankReference")}: ${o.bank_reference ?? "—"}`}</Txt>
          {!o.bank_submitted_at ? <Txt muted size={12}>{t("bankNotSubmitted")}</Txt> : null}
          <Row>
            <Button title={t("bankConfirm")} loading={busy === "bank_ok"} style={{ flex: 1 }}
              onPress={() => confirm(t("bankConfirm"), () => run("bank_ok", () => callFn("payments", { action: "confirm_bank_transfer", order_id: o.id })))} />
            <Button title={t("reject")} variant="danger" disabled={!!busy} style={{ flex: 1 }}
              onPress={() => confirm(t("reject"), () => run("bank_no", () => callFn("payments", { action: "reject_bank_transfer", order_id: o.id })), true)} />
          </Row>
        </Card>
      ) : null}

      <Card>
        <Txt bold>{t("reqActions")}</Txt>
        {o.conversation_id ? <Button title={t("openChat")} icon="chatbubbles-outline" variant="secondary" onPress={() => router.push(`/chat/${o.conversation_id}`)} /> : null}
        {waiting ? (
          <Row>
            <Button title={t("reqExtend24")} icon="time-outline" variant="secondary" loading={busy === "extend_deadline24"} style={{ flex: 1 }}
              onPress={() => confirm(t("reqExtend24"), () => action("extend_deadline", 24))} />
            <Button title={t("reqExtend48")} variant="secondary" loading={busy === "extend_deadline48"} style={{ flex: 1 }}
              onPress={() => confirm(t("reqExtend48"), () => action("extend_deadline", 48))} />
          </Row>
        ) : null}
        {o.status === "answered" ? <Button title={t("reqMarkCompleted")} icon="checkmark-done-outline" variant="secondary" loading={busy === "mark_completed"}
          onPress={() => confirm(t("reqMarkCompleted"), () => action("mark_completed"))} /> : null}
        {o.status === "pending_payment" && !o.payment_intent_id && !o.provider_payment_id ? <Button title={t("reqCancelUnpaid")} icon="close-circle-outline" variant="danger" loading={busy === "cancel_unpaid"}
          onPress={() => confirm(t("reqCancelUnpaid"), () => action("cancel_unpaid"), true)} /> : null}
        {!["refunded", "cancelled", "expired", "pending_payment"].includes(o.status) ? (
          <Button title={t("refund")} icon="return-down-back-outline" variant="danger" loading={busy === "refund"}
            onPress={() => confirm(t("refund"), () => run("refund", () => callFn("payments", { action: "refund", order_id: o.id })), true)} />
        ) : null}
      </Card>

      {audit.length ? (
        <Card>
          <Txt bold>{t("auditTitle")}</Txt>
          {audit.map((a) => (
            <View key={a.id} style={{ gap: 2 }}>
              <Txt size={14}>{`${t(AUDIT_LABEL[a.action] ?? "auditOther")} · ${a.admin?.display_name ?? "—"}`}</Txt>
              <Txt muted size={12}>{dateTime(a.created_at)}</Txt>
            </View>
          ))}
        </Card>
      ) : null}
      <View style={{ height: space(4) }} />
    </Screen>
  );
}
