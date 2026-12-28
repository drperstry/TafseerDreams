// Web build of the live voice consultation, using livekit-client directly
// (the React Native LiveKit SDK is native-only). Audio-only, same limits.
import { router, useLocalSearchParams } from "expo-router";
import { Room, RoomEvent, Track, type RemoteParticipant } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Avatar, Button, Row, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { duration } from "@/lib/format";
import { t } from "@/lib/i18n";
import { callFn } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export default function Call() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const room = useRef<Room | null>(null);
  const [maxMinutes, setMaxMinutes] = useState(0);
  const [other, setOther] = useState<RemoteParticipant | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  const ended = useRef(false);
  // Leaving fires Disconnected too: go back once, or the chat screen is popped as well.
  const leave = () => { if (ended.current) return; ended.current = true; router.back(); };
  const end = () => { leave(); room.current?.disconnect(); };

  useEffect(() => {
    let active = true;
    const r = new Room({ adaptiveStream: false, dynacast: false });
    room.current = r;
    const sync = () => setOther([...r.remoteParticipants.values()][0] ?? null);
    r.on(RoomEvent.ParticipantConnected, sync)
      .on(RoomEvent.ParticipantDisconnected, sync)
      .on(RoomEvent.ActiveSpeakersChanged, (ps) => setSpeaking(ps.some((p) => p.identity !== r.localParticipant.identity)))
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) document.body.appendChild(track.attach());
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => { track.detach().forEach((el) => el.remove()); })
      .on(RoomEvent.Disconnected, () => { if (active) leave(); });
    (async () => {
      try {
        const res = await callFn<{ token: string; url: string; max_minutes: number }>("calls", { conversation_id: id, ring: true });
        if (!active) return;
        setMaxMinutes(res.max_minutes);
        await r.connect(res.url, res.token);
        await r.localParticipant.setMicrophoneEnabled(true);
        sync();
      } catch (e: any) {
        // The browser refuses the microphone with a NotAllowedError.
        Alert.alert(t("error"), t(e?.name === "NotAllowedError" ? "micDenied" : dbErrorKey(e?.message)));
        leave();
      }
    })();
    return () => { active = false; r.disconnect(); };
  }, [id]);

  useEffect(() => {
    if (!other) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [other]);

  useEffect(() => {
    if (maxMinutes && elapsed >= maxMinutes * 60) end();
  }, [elapsed, maxMinutes]);

  async function toggleMic() {
    await room.current?.localParticipant.setMicrophoneEnabled(!micOn);
    setMicOn(!micOn);
  }

  const name = other?.name || other?.identity;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: "center", justifyContent: "space-between", paddingVertical: space(20) }}>
      <View style={{ alignItems: "center", gap: space(3) }}>
        <Avatar name={name ?? "…"} size={120} />
        <Txt size={24} bold>{name ?? t("connecting")}</Txt>
        {other ? <Txt muted>{`${duration(elapsed)} / ${maxMinutes}:00`}</Txt> : <Ionicons name="call-outline" size={22} color={c.muted} accessibilityLabel={t("connecting")} />}
        {speaking ? <Ionicons name="volume-high-outline" size={24} color={c.primary} accessibilityLabel={t("speaking")} /> : null}
      </View>
      <Row gap={4}>
        <Button title={micOn ? t("mute") : t("unmute")} variant="secondary" onPress={toggleMic} style={{ minWidth: 120 }} />
        <Button title={t("endCall")} variant="danger" onPress={end} style={{ minWidth: 120 }} />
      </Row>
    </View>
  );
}
