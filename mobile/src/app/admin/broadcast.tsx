import { useState } from "react";
import { Alert } from "react-native";
import { Button, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { t } from "@/lib/i18n";
import { callFn } from "@/lib/supabase";

export default function Broadcast() {
  const [audience, setAudience] = useState<"mofasers" | "users" | "all">("mofasers");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!title.trim() || !message.trim()) return;
    setBusy(true);
    try {
      const res = await callFn<{ recipients: number }>("push", { action: "broadcast", audience, title: title.trim(), message: message.trim() });
      Alert.alert(t("ok"), String(res.recipients));
      setTitle(""); setMessage("");
    } catch (e: any) {
      Alert.alert(t("error"), e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Txt muted>{t("audience")}</Txt>
      <Row>
        <Chip text={t("mofasers")} selected={audience === "mofasers"} onPress={() => setAudience("mofasers")} />
        <Chip text={t("users")} selected={audience === "users"} onPress={() => setAudience("users")} />
        <Chip text={t("all")} selected={audience === "all"} onPress={() => setAudience("all")} />
      </Row>
      <Input label={t("title")} value={title} onChangeText={setTitle} />
      <Input label={t("message")} value={message} onChangeText={setMessage} multiline />
      <Button title={t("sendBroadcast")} icon="📣" onPress={send} loading={busy} />
    </Screen>
  );
}
