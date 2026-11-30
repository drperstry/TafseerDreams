import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Input, Screen, Txt } from "@/components/ui";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function Verify() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function verify(value = code) {
    if (value.length < 6) return;
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: value, type: "email" });
    setBusy(false);
    if (error) Alert.alert(t("error"), error.message);
  }

  async function resend() {
    const { error } = await supabase.auth.signInWithOtp({ email });
    Alert.alert(error ? t("error") : t("ok"), error?.message ?? email);
  }

  return (
    <Screen>
      <Txt size={22} bold style={{ marginTop: 80 }}>{t("code")}</Txt>
      <Txt muted>{email}</Txt>
      <Input
        value={code}
        onChangeText={(v) => { const d = v.replace(/\D/g, "").slice(0, 8); setCode(d); if (d.length === 6) verify(d); }}
        keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={8}
        style={{ fontSize: 28, letterSpacing: 12, textAlign: "center" }} autoFocus
      />
      <Button title={t("verify")} onPress={() => verify()} loading={busy} />
      <Button title={t("resend")} variant="ghost" onPress={resend} />
      <Button title={t("cancel")} variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
