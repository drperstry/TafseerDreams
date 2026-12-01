import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Badge, Button, Card, Chip, Row, Screen, Txt } from "@/components/ui";
import { money, timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";

const FILTERS = [["filterBank", ["pending_payment"]], ["filterActive", ["paid", "in_progress"]], ["filterAnswered", ["answered"]], ["filterDone", ["completed"]], ["filterRefunds", ["refund_pending", "refunded"]]] as const;

export default function AdminOrders() {
  const [f, setF] = useState(0);
  const [rows, setRows] = useState<any[]>([]);
  const load = useCallback(async () => {
    let q = supabase.from("orders")
      .select("*, u:profiles!orders_user_id_fkey(display_name), m:profiles!orders_mofaser_id_fkey(display_name)")
      .in("status", FILTERS[f][1] as unknown as string[]);
    if (f === 0) q = q.eq("payment_method", "bank_transfer");
    const { data } = await q.order("created_at", { ascending: false }).limit(100);
    setRows(data ?? []);
  }, [f]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function refund(id: string) {
    Alert.alert(t("refund"), "", [
      { text: t("cancel"), style: "cancel" },
      { text: t("refund"), style: "destructive", onPress: async () => {
        try { await callFn("payments", { action: "refund", order_id: id }); load(); }
        catch (e: any) { Alert.alert(t("error"), e.message); }
      } },
    ]);
  }

  const [busyId, setBusyId] = useState<string | null>(null);
  async function bank(action: "confirm_bank_transfer" | "reject_bank_transfer", id: string) {
    if (busyId) return;
    setBusyId(id);
    try { await callFn("payments", { action, order_id: id }); load(); }
    catch (e: any) { Alert.alert(t("error"), e.message); }
    finally { setBusyId(null); }
  }

  return (
    <Screen onRefresh={load}>
      <Row style={{ flexWrap: "wrap" }}>{FILTERS.map(([name], i) => <Chip key={name} text={t(name)} selected={f === i} onPress={() => setF(i)} />)}</Row>
      {rows.map((o) => {
        const late = o.due_at && new Date(o.due_at) < new Date() && ["paid", "in_progress"].includes(o.status);
        return (
          <Card key={o.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt bold>{o.u?.display_name} → {o.m?.display_name}</Txt>
              <Badge text={late ? t("late") : t(`status_${o.status}` as any)} tone={late ? "danger" : "accent"} />
            </Row>
            <Txt muted size={13}>{money(o.price_cents, o.currency)} · {t("commission")}: {money(o.commission_cents, o.currency)} · {timeAgo(o.created_at)}</Txt>
            {o.payment_method === "bank_transfer" && o.status === "pending_payment" ? (
              <Card style={{ padding: 12 }}>
                <Txt size={13}>🏦 {t("bankSenderName")}: <Txt bold size={13}>{o.bank_sender_name ?? "—"}</Txt></Txt>
                <Txt size={13}>{t("bankReference")}: <Txt bold size={13}>{o.bank_reference ?? "—"}</Txt></Txt>
                {!o.bank_submitted_at ? <Txt muted size={12}>{t("bankNotSubmitted")}</Txt> : null}
                <Row>
                  <Button title={t("bankConfirm")} onPress={() => bank("confirm_bank_transfer", o.id)} loading={busyId === o.id} style={{ flex: 1 }} />
                  <Button title={t("reject")} variant="danger" onPress={() => bank("reject_bank_transfer", o.id)} disabled={busyId === o.id} style={{ flex: 1 }} />
                </Row>
              </Card>
            ) : null}
            <Row>
              {o.conversation_id ? <Button title={t("openChat")} variant="secondary" onPress={() => router.push(`/chat/${o.conversation_id}`)} /> : null}
              {!["refunded", "cancelled", "pending_payment"].includes(o.status) ? <Button title={t("refund")} variant="danger" onPress={() => refund(o.id)} /> : null}
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
