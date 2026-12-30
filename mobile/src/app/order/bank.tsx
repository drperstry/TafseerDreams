import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { Badge, Button, Card, Input, LoadError, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { money } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { loadBankTransfer, type BankDetails, type BankOrder } from "@/lib/order-steps";
import { supabase } from "@/lib/supabase";

/** Bank transfer checkout: show the platform's bank details, then the dreamer confirms the transfer (text only). */
export default function BankTransfer() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [data, setData] = useState<{ order: BankOrder; bank: BankDetails } | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [attempt, setAttempt] = useState(0); // "Retry" reads again
  const [sender, setSender] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null);
    setLoadError(null);
    loadBankTransfer(orderId).then((d) => { if (live) setData(d); },
      (e) => { if (live) setLoadError(dbErrorKey(e?.message)); });
    return () => { live = false; };
  }, [orderId, attempt]);

  async function submit() {
    if (sender.trim().length < 2) return Alert.alert(t("error"), t("bankSenderName"));
    setBusy(true);
    const { error } = await supabase.rpc("submit_bank_transfer", { oid: orderId, sender_name: sender, reference });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    Alert.alert(t("bankSubmitted"));
    router.replace("/orders");
  }

  if (!data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t("payBank") }} />
        {loadError ? <LoadError error={loadError} onRetry={() => setAttempt((n) => n + 1)} /> : <Txt muted>…</Txt>}
      </Screen>
    );
  }
  const { order, bank } = data;
  const submitted = !!order.bank_submitted_at;

  return (
    <Screen>
      <Stack.Screen options={{ title: t("payBank") }} />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt bold>{order.services?.title}</Txt>
          <Txt bold size={20}>{money(order.price_cents, order.currency)}</Txt>
        </Row>
        <Txt muted size={13}>{t("bankInstructions")}</Txt>
      </Card>
      <Card>
        <Detail label={t("bankName")} value={bank.bank_name} />
        <Detail label={t("bankAccountName")} value={bank.bank_account_name} />
        <Detail label="IBAN" value={bank.bank_iban} ltr />
      </Card>
      {submitted ? (
        <Badge text={`⏳ ${t("bankAwaiting")}`} tone="accent" />
      ) : order.status !== "pending_payment" ? (
        <Badge text={t(`status_${order.status}` as any)} tone="muted" />
      ) : (
        <>
          <Input label={t("bankSenderName")} value={sender} onChangeText={setSender} maxLength={120} />
          <Input label={t("bankReference")} value={reference} onChangeText={setReference} maxLength={120} />
          <Txt muted size={12}>{t("bankNote")}</Txt>
          <Button title={t("bankIPaid")} onPress={submit} loading={busy} />
        </>
      )}
    </Screen>
  );
}

function Detail({ label, value, ltr }: { label: string; value: string | null; ltr?: boolean }) {
  return (
    <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
      <Txt muted>{label}</Txt>
      <Txt bold selectable style={ltr ? { writingDirection: "ltr" } : undefined}>{value || "—"}</Txt>
    </Row>
  );
}
