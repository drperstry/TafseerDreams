// Live voice consultation (LiveKit / WebRTC, encrypted with DTLS-SRTP).
// Audio-only keeps bandwidth (and LiveKit cost) at ~30kbps per participant.
import { AudioSession, LiveKitRoom, registerGlobals, useLocalParticipant, useRemoteParticipants } from "@livekit/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Button, Row, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { duration } from "@/lib/format";
import { t } from "@/lib/i18n";
import { callFn } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

registerGlobals();

function CallUI({ maxMinutes, onEnd }: { maxMinutes: number; onEnd: () => void }) {
  const c = useTheme();
  const remotes = useRemoteParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [elapsed, setElapsed] = useState(0);
  const other = remotes[0];

  useEffect(() => {
    if (!other) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [other]);

  useEffect(() => {
    if (elapsed >= maxMinutes * 60) onEnd();
  }, [elapsed, maxMinutes, onEnd]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "space-between", paddingVertical: space(20) }}>
      <View style={{ alignItems: "center", gap: space(3) }}>
        <Avatar name={other?.name ?? "…"} size={120} />
        <Txt size={24} bold>{other?.name ?? t("connecting")}</Txt>
        {other ? <Txt muted>{`${duration(elapsed)} / ${maxMinutes}:00`}</Txt> : <Ionicons name="call-outline" size={22} color={c.muted} accessibilityLabel={t("connecting")} />}
        {other?.isSpeaking ? <Ionicons name="volume-high-outline" size={24} color={c.primary} accessibilityLabel={t("speaking")} /> : null}
      </View>
      <Row gap={4}>
        <Button
          title={isMicrophoneEnabled ? t("mute") : t("unmute")}
          variant="secondary"
          onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
          style={{ minWidth: 120 }}
        />
        <Button title={t("endCall")} variant="danger" onPress={onEnd} style={{ minWidth: 120 }} />
      </Row>
    </View>
  );
}

export default function Call() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const [conn, setConn] = useState<{ token: string; url: string; max_minutes: number } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await AudioSession.startAudioSession();
        const res = await callFn<{ token: string; url: string; max_minutes: number }>("calls", { conversation_id: id, ring: true });
        if (active) setConn(res);
      } catch (e: any) {
        Alert.alert(t("error"), t(dbErrorKey(e?.message)));
        end();
      }
    })();
    return () => {
      active = false;
      AudioSession.stopAudioSession();
    };
  }, [id]);

  // Hanging up also fires onDisconnected: go back once, or the chat screen is popped as well.
  const ended = useRef(false);
  const end = () => { if (ended.current) return; ended.current = true; router.back(); };

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: c.bg }}>
      {conn ? (
        <LiveKitRoom serverUrl={conn.url} token={conn.token} connect audio video={false} onDisconnected={end}
          options={{ adaptiveStream: false, dynacast: false }}>
          <CallUI maxMinutes={conn.max_minutes} onEnd={end} />
        </LiveKitRoom>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Txt muted>{t("connecting")}</Txt></View>
      )}
    </SafeAreaView>
  );
}
