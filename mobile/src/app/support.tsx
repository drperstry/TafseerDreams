import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Badge, Button, Card, Input, LoadError, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { timeAgo } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { ConversationRow } from "@/lib/types";

const FAQ = [["faq1q", "faq1a"], ["faq2q", "faq2a"], ["faq3q", "faq3a"]] as const;

export default function Support() {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [tickets, setTickets] = useState<ConversationRow[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [busy, setBusy] = useState(false);
  const { features } = useFeatures();

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("my_conversations");
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setTickets(((data as ConversationRow[]) ?? []).filter((c) => c.kind === "support"));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function open() {
    if (!subject.trim() || !message.trim()) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("open_support_ticket", { subject: subject.trim(), first_message: message.trim() });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    setSubject(""); setMessage("");
    router.push(`/chat/${data}`);
  }

  return (
    <Screen onRefresh={load}>
      {FAQ.map(([q, a]) => <Card key={q}><Txt bold>{t(q)}</Txt><Txt muted>{t(a)}</Txt></Card>)}
      <Txt bold size={18}>{t("newTicket")}</Txt>
      {features.support_tickets ? (
        <>
          <Input label={t("subject")} value={subject} onChangeText={setSubject} />
          <Input label={t("message")} value={message} onChangeText={setMessage} multiline />
          <Button title={t("send")} onPress={open} loading={busy} />
        </>
      ) : <Txt muted>{t("featureOff")}</Txt>}
      <LoadError error={loadError} onRetry={load} />
      {tickets.map((tk) => (
        <Card key={tk.id} onPress={() => router.push(`/chat/${tk.id}`)}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>{tk.subject}</Txt>
            <Badge text={tk.is_open ? t("open") : t("closed")} tone={tk.is_open ? "accent" : "muted"} />
          </Row>
          <Txt muted size={12}>{timeAgo(tk.last_message_at)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
