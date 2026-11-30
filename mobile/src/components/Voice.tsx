import {
  AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { duration } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

// Low-bitrate mono AAC (~32kbps): a 1-minute voice note ≈ 240KB.
// Keeps storage + egress cost minimal while staying clear for speech.
const VOICE_PRESET = {
  ...RecordingPresets.LOW_QUALITY,
  extension: ".m4a",
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 32000,
  android: { ...RecordingPresets.LOW_QUALITY.android, extension: ".m4a", outputFormat: "mpeg4" as const, audioEncoder: "aac" as const },
  ios: { ...RecordingPresets.LOW_QUALITY.ios, extension: ".m4a" },
};

const MAX_SECONDS = 180;

export function VoiceRecorderButton({ conversationId, disabled }: { conversationId: string; disabled?: boolean }) {
  const c = useTheme();
  const recorder = useAudioRecorder(VOICE_PRESET);
  const state = useAudioRecorderState(recorder, 250);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (state.isRecording && state.durationMillis / 1000 >= MAX_SECONDS) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.durationMillis]);

  async function start() {
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) return Alert.alert(t("error"), "Microphone permission denied");
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  }

  async function stop() {
    const seconds = Math.round(state.durationMillis / 1000);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    const uri = recorder.uri;
    if (!uri || seconds < 1) return;
    setUploading(true);
    try {
      const path = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2)}.m4a`;
      const bytes = await (await fetch(uri)).arrayBuffer();
      const { error } = await supabase.storage.from("audio").upload(path, bytes, { contentType: "audio/mp4" });
      if (error) throw error;
      const { error: e2 } = await supabase.from("messages").insert({
        conversation_id: conversationId, kind: "voice", audio_path: path, audio_seconds: seconds,
      });
      if (e2) throw e2;
    } catch (e: any) {
      Alert.alert(t("error"), e.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Pressable
      disabled={disabled || uploading}
      onPress={state.isRecording ? stop : start}
      accessibilityLabel={state.isRecording ? t("recording") : t("holdToRecord")}
      style={{
        width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
        backgroundColor: state.isRecording ? c.danger : c.card, borderWidth: 1, borderColor: c.border,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text style={{ fontSize: 18, color: state.isRecording ? "#fff" : c.text }}>
        {uploading ? "…" : state.isRecording ? `■ ${duration(state.durationMillis / 1000)}` : "🎤"}
      </Text>
    </Pressable>
  );
}

const urlCache = new Map<string, { url: string; exp: number }>();

async function signedUrl(path: string): Promise<string | null> {
  const hit = urlCache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  // Short-lived signed URL: audio is never publicly reachable.
  const { data } = await supabase.storage.from("audio").createSignedUrl(path, 600);
  if (!data?.signedUrl) return null;
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 540_000 });
  return data.signedUrl;
}

export function VoicePlayer({ path, seconds, color }: { path: string; seconds: number | null; color: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const player = useAudioPlayer(url ? { uri: url } : null);
  const status = useAudioPlayerStatus(player);

  if (path === "expired") return <Text style={{ color }}>🎤 —</Text>;

  async function toggle() {
    if (!url) {
      const u = await signedUrl(path);
      if (!u) return;
      setUrl(u);
      setTimeout(() => player.play(), 300);
      return;
    }
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish || (status.duration && status.currentTime >= status.duration)) player.seekTo(0);
      player.play();
    }
  }

  const total = status.duration || seconds || 0;
  return (
    <Pressable onPress={toggle} style={{ flexDirection: "row", alignItems: "center", gap: space(2), minWidth: 140 }}>
      <Text style={{ color, fontSize: 20 }}>{status.playing ? "❚❚" : "▶"}</Text>
      <View style={{ flex: 1, height: 3, backgroundColor: color, opacity: 0.3, borderRadius: 2 }}>
        <View style={{ width: `${total ? (status.currentTime / total) * 100 : 0}%`, height: 3, backgroundColor: color, borderRadius: 2 }} />
      </View>
      <Text style={{ color, fontSize: 12 }}>{duration(status.playing ? status.currentTime : total)}</Text>
    </Pressable>
  );
}
