import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Badge, Button, Card, Chip, Row, Screen, Txt } from "@/components/ui";
import { money, timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";

const FILTERS = [["filterActive", ["paid", "in_progress"]], ["filterAnswered", ["answered"]], ["filterDone", ["completed"]], ["filterRefunds", ["refund_pending", "refunded"]]] as const;

export default function AdminOrders() {
  const [f, setF] = useState(0);
  const [rows, setRows] = useState<any[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from("orders")
      .select("*, u:profiles!orders_user_id_fkey(display_name), m:profiles!orders_mofaser_id_fkey(display_name)")
      .in("status", FILTERS[f][1] as unknown as string[]).order("created_at", { ascending: false }).limit(100);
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
            <Row>
              {o.conversation_id ? <Button title={t("openChat")} variant="secondary" onPress={() => router.push(`/chat/${o.conversation_id}`)} /> : null}
              {!["refunded", "cancelled"].includes(o.status) ? <Button title={t("refund")} variant="danger" onPress={() => refund(o.id)} /> : null}
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
