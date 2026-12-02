import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, View } from "react-native";
import { Button, Card, Icon, IconText, Row, Txt } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import { callFn, supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

/** Shown before every recorded call: both participants must accept the recording. */
export function RecordingConsent({ onAccept, onCancel }: { onAccept: () => void; onCancel: () => void }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: space(5), gap: space(4) }}>
      <View style={{ alignSelf: "center", width: 88, height: 88, borderRadius: 30, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name="recording-outline" size={44} color={c.primary} />
      </View>
      <Txt bold size={22} accessibilityRole="header" style={{ textAlign: "center" }}>{t("recordingConsentTitle")}</Txt>
      <Txt muted style={{ textAlign: "center", lineHeight: 24 }}>{t("recordingConsentBody")}</Txt>
      <Button title={t("recordingConsentAccept")} icon="checkmark-circle-outline" onPress={onAccept} />
      <Button title={t("cancel")} variant="ghost" onPress={onCancel} />
    </View>
  );
}

type Recording = { id: string; started_at: string; status: "recording" | "ready" | "failed" };

/** Recordings of a conversation's calls (participants and admins; RLS). Hidden when there are none. */
export function CallRecordings({ conversationId }: { conversationId: string }) {
  const c = useTheme();
  const [rows, setRows] = useState<Recording[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("call_recordings").select("id, started_at, status")
      .eq("conversation_id", conversationId).neq("status", "failed").order("started_at", { ascending: false }).limit(20);
    setRows((data as Recording[]) ?? []);
  }, [conversationId]);
  useEffect(() => { load(); }, [load]);

  async function play(r: Recording) {
    if (busy) return;
    setBusy(r.id);
    try {
      const { url } = await callFn<{ url: string }>("calls", { action: "recording_url", recording_id: r.id });
      await Linking.openURL(url);
    } catch (e: any) {
      Alert.alert(t("error"), String(e?.message ?? "").includes("recording_not_ready") ? t("recordingNotReady") : e?.message ?? t("networkError"));
    } finally {
      setBusy(null);
    }
  }

  if (!rows.length) return null;
  return (
    <Card>
      <IconText icon="recording-outline" bold color={c.primary}>{t("callRecordings")}</IconText>
      {rows.map((r) => (
        <Row key={r.id} style={{ justifyContent: "space-between" }}>
          <Txt muted size={13}>{dateTime(r.started_at)}</Txt>
          <Button title={t("playRecording")} icon="play-circle-outline" variant="secondary" loading={busy === r.id}
            onPress={() => play(r)} style={{ paddingVertical: 8 }} />
        </Row>
      ))}
      <Txt muted size={12}>{t("recordingRetentionNote")}</Txt>
    </Card>
  );
}
