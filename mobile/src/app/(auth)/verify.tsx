import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Input, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { useHydrated } from "@/lib/hydrated";
import { t } from "@/lib/i18n";
import { toLatinDigits } from "@/lib/format";
import { supabase } from "@/lib/supabase";

export default function Verify() {
  const { email, phone, channel } = useLocalSearchParams<{ email?: string; phone?: string; channel?: "whatsapp" | "sms" }>();
  // The web prerender has no query string: show where the code went after hydration.
  const hydrated = useHydrated();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function verify(value = code) {
    if (value.length < 6) return;
    setBusy(true);
    try {
      const { error } = phone
        ? await supabase.auth.verifyOtp({ phone, token: value, type: "sms" })
        : await supabase.auth.verifyOtp({ email: email!, token: value, type: "email" });
      if (error) Alert.alert(t("error"), t(dbErrorKey(error.message)));
    } catch {
      Alert.alert(t("error"), t("networkError"));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    try {
      const { error } = phone
        ? await supabase.auth.signInWithOtp({ phone, options: { channel: channel ?? "whatsapp" } })
        : await supabase.auth.signInWithOtp({ email: email! });
      Alert.alert(error ? t("error") : t("ok"), error ? t(dbErrorKey(error.message)) : phone ?? email);
    } catch {
      Alert.alert(t("error"), t("networkError"));
    }
  }

  return (
    <Screen>
      <Txt size={22} bold style={{ marginTop: 80 }}>{t("code")}</Txt>
      {hydrated && phone ? <Txt muted>{channel === "sms" ? t("codeSentSms") : t("codeSentWhatsapp")}</Txt> : null}
      {hydrated ? <Txt muted style={{ writingDirection: "ltr" }}>{phone ?? email}</Txt> : null}
      <Input
        value={code}
        onChangeText={(v) => { const d = toLatinDigits(v).replace(/\D/g, "").slice(0, 8); setCode(d); if (d.length === 6) verify(d); }}
        keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={8}
        style={{ fontSize: 28, letterSpacing: 12, textAlign: "center" }} autoFocus
      />
      <Button title={t("verify")} onPress={() => verify()} loading={busy} />
      <Button title={t("resend")} variant="ghost" onPress={resend} />
      <Button title={t("cancel")} variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
