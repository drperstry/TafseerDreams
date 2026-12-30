import * as Linking from "expo-linking";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, LoadError, Row, Screen, Stat, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { loadEarnings, type EarningsData } from "@/lib/earnings";
import { money, timeAgo } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { callFn } from "@/lib/supabase";

export default function Earnings() {
  const { profile } = useAuth();
  const [data, setData] = useState<EarningsData | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await loadEarnings(profile!.id));
      setLoadError(null);
    } catch (e) {
      setLoadError(dbErrorKey((e as Error)?.message)); // keep what is on screen
    }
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
      <LoadError error={loadError} onRetry={load} />
      {!data ? (loadError ? null : <Txt muted>…</Txt>) : (
        <>
          <Row>
            <Stat label={t("balance")} value={money(data.balanceCents)} />
            <Stat label={t("earned")} value={money(data.earnedCents)} />
          </Row>
          <Button title={t("connectPayouts")} icon={data.connected ? "checkmark-circle" : "card-outline"} variant={data.connected ? "secondary" : "primary"} onPress={connect} />
          {data.entries.map((e) => (
            <Card key={e.id}>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt>{t(`ledger_${e.kind}` as any)}</Txt>
                <Txt bold>{e.kind === "earning" ? "+" : "−"}{money(e.amount_cents, e.currency)}</Txt>
              </Row>
              <Txt muted size={12}>{timeAgo(e.created_at)}</Txt>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
