import { useState } from "react";
import { Alert } from "react-native";
import { Button, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function Broadcast() {
  const [audience, setAudience] = useState<"mofasers" | "users" | "all">("mofasers");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!title.trim() || !message.trim()) return;
    setBusy(true);
    // One SQL call writes the broadcast + every inbox row; pushes go out in bulk from the server.
    const { data, error } = await supabase.rpc("admin_broadcast", { audience, title: title.trim(), body: message.trim() });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    Alert.alert(t("ok"), String(data ?? 0));
    setTitle(""); setMessage("");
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
      <Button title={t("sendBroadcast")} icon="megaphone-outline" onPress={send} loading={busy} />
    </Screen>
  );
}
