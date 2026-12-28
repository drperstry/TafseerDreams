import * as Linking from "expo-linking";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Row, Screen, Stat, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { money, timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";

export default function Earnings() {
  const { profile } = useAuth();
  const [sum, setSum] = useState<Record<string, number>>({});
  const [entries, setEntries] = useState<any[]>([]);
  const [connected, setConnected] = useState(false);
  const load = useCallback(async () => {
    const [{ data: s }, { data: e }, { data: payout }] = await Promise.all([
      supabase.rpc("my_earnings"),
      supabase.from("ledger_entries").select("*").eq("mofaser_id", profile!.id).order("created_at", { ascending: false }).limit(50),
      supabase.rpc("my_payout_status"), // payout account id itself is not readable by clients
    ]);
    setConnected(!!(payout as { connected?: boolean } | null)?.connected);
    setSum(s ?? {});
    setEntries(e ?? []);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function connect() {
    try {
      const { url } = await callFn<{ url: string }>("payments", { action: "connect_onboarding" });
      Linking.openURL(url);
    } catch (e: any) {
      Alert.alert(t("error"), t(dbErrorKey(e?.message)));
    }
  }

  return (
    <Screen onRefresh={load}>
      <Row>
        <Stat label={t("balance")} value={money(sum.balance_cents ?? 0)} />
        <Stat label={t("earned")} value={money(sum.earned_cents ?? 0)} />
      </Row>
      <Button title={t("connectPayouts")} icon={connected ? "checkmark-circle" : "card-outline"} variant={connected ? "secondary" : "primary"} onPress={connect} />
      {entries.map((e) => (
        <Card key={e.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt>{t(`ledger_${e.kind}` as any)}</Txt>
            <Txt bold>{e.kind === "earning" ? "+" : "−"}{money(e.amount_cents, e.currency)}</Txt>
          </Row>
          <Txt muted size={12}>{timeAgo(e.created_at)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
