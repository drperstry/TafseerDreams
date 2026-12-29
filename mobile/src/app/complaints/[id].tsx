import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { Badge, Button, Card, Chip, Empty, Input, LoadError, Row, Screen, Txt, IconText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { categoryLabel, COMPLAINT_STATUSES, statusLabel, statusTone } from "@/lib/complaints";
import { dbErrorKey } from "@/lib/db-errors";
import { dateTime } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { radius, softShadow, space, useTheme } from "@/lib/theme";

/** One complaint thread. Loads on open / after sending (no realtime: low volume, saves cost). */
export default function Complaint() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const c = useTheme();
  const isAdmin = profile?.role === "admin";
  const [complaint, setComplaint] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [cm, msgs] = await Promise.all([
      supabase.from("complaints").select("*, orders(id, conversation_id), profiles(display_name)").eq("id", id).maybeSingle(),
      supabase.from("complaint_messages").select("*").eq("complaint_id", id).order("created_at"),
    ]);
    const error = cm.error ?? msgs.error;
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setLoaded(true);
    setComplaint(cm.data);
    setMessages(msgs.data ?? []);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc("add_complaint_message", { cid: id, body: text.trim() });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    setText("");
    load();
  }

  async function setStatus(s: string) {
    const { error } = await supabase.rpc("set_complaint_status", { cid: id, new_status: s, note: note.trim() || null });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    setNote("");
    load();
  }

  if (!complaint) {
    return (
      <Screen>
        <LoadError error={loadError} onRetry={load} />
        {loadError ? null : loaded ? <Empty /> : <Txt muted>…</Txt>}
      </Screen>
    );
  }

  return (
    <Screen onRefresh={load}>
      <Stack.Screen options={{ title: `#${complaint.number}` }} />
      <LoadError error={loadError} onRetry={load} />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt bold style={{ flex: 1 }}>{complaint.subject}</Txt>
          <Badge text={statusLabel(complaint.status)} tone={statusTone(complaint.status)} />
        </Row>
        <Txt muted size={13}>
          {categoryLabel(complaint.category)}{complaint.channel === "whatsapp" ? " · WhatsApp" : ""}
          {isAdmin && complaint.profiles?.display_name ? ` · ${complaint.profiles.display_name}` : ""}
        </Txt>
        {complaint.whatsapp_phone ? <IconText icon="logo-whatsapp" muted size={13}>{complaint.whatsapp_phone}</IconText> : null}
        {complaint.resolution ? <IconText icon="checkmark-circle-outline" size={14}>{complaint.resolution}</IconText> : null}
        {isAdmin && complaint.orders?.conversation_id ? (
          <Button title={t("openChat")} variant="secondary" onPress={() => router.push(`/chat/${complaint.orders.conversation_id}`)} />
        ) : null}
      </Card>

      {messages.map((m) => {
        const mine = isAdmin ? m.sender === "admin" : m.sender === "user";
        if (m.sender === "system") {
          return <Txt key={m.id} muted size={12} style={{ textAlign: "center" }}>{m.body}</Txt>;
        }
        return (
          <View key={m.id} style={{
            alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", padding: space(3), borderRadius: radius,
            backgroundColor: mine ? c.bubbleMine : c.bubbleOther, gap: 4, ...(mine ? {} : softShadow(c)),
          }}>
            <Txt style={{ color: mine ? c.bubbleMineText : c.bubbleOtherText }}>{m.body}</Txt>
            <Txt size={11} style={{ color: mine ? c.bubbleMineText : c.muted, opacity: mine ? 0.75 : 1 }}>
              {m.sender === "admin" ? `${t("supportTeam")} · ` : ""}{m.via === "whatsapp" ? "WhatsApp · " : ""}{dateTime(m.created_at)}
              {isAdmin && m.wa_status === "failed" ? ` · ${t("waFailed")}` : ""}
            </Txt>
          </View>
        );
      })}

      <Input value={text} onChangeText={setText} placeholder={t("typeMessage")} multiline maxLength={4000} />
      <Button title={t("send")} onPress={send} loading={busy} />

      {isAdmin ? (
        <Card>
          <Txt bold>{t("complaintStatus")}</Txt>
          <Input value={note} onChangeText={setNote} placeholder={t("resolutionNote")} multiline />
          <Row style={{ flexWrap: "wrap" }}>
            {COMPLAINT_STATUSES.map((s) => <Chip key={s} text={statusLabel(s)} selected={complaint.status === s} onPress={() => setStatus(s)} />)}
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
