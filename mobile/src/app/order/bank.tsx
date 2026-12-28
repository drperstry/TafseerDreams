import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { Badge, Button, Card, Input, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { money } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Bank transfer checkout: show the platform's bank details, then the dreamer confirms the transfer (text only). */
export default function BankTransfer() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [order, setOrder] = useState<any>(null);
  const [bank, setBank] = useState<{ bank_name: string | null; bank_account_name: string | null; bank_iban: string | null } | null>(null);
  const [sender, setSender] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from("orders").select("id, price_cents, currency, status, bank_submitted_at, services(title)").eq("id", orderId).single()
      .then(({ data }) => setOrder(data));
    supabase.from("app_settings").select("bank_name, bank_account_name, bank_iban").eq("id", 1).single()
      .then(({ data }) => setBank(data as any));
  }, [orderId]);

  async function submit() {
    if (sender.trim().length < 2) return Alert.alert(t("error"), t("bankSenderName"));
    setBusy(true);
    const { error } = await supabase.rpc("submit_bank_transfer", { oid: orderId, sender_name: sender, reference });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    Alert.alert(t("bankSubmitted"));
    router.replace("/orders");
  }

  if (!order || !bank) return <Screen><Txt muted>…</Txt></Screen>;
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
