import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { Button, Input, Screen, Txt } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { useFeatures } from "@/lib/features";
import { getLocale, setLocale, t } from "@/lib/i18n";
import { passkeySupported, signInWithPasskey } from "@/lib/passkey";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export default function SignIn() {
  const c = useTheme();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [canPasskey, setCanPasskey] = useState(false);
  const { features } = useFeatures();

  useEffect(() => {
    try { setCanPasskey(passkeySupported()); } catch { setCanPasskey(false); }
  }, []);

  async function sendCode() {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return Alert.alert(t("error"), t("email"));
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) return Alert.alert(t("error"), error.message);
    router.push({ pathname: "/verify", params: { email: e } });
  }

  async function passkey() {
    setBusy(true);
    try { await signInWithPasskey(); } catch (e: any) { if (!/cancel/i.test(e.message)) Alert.alert(t("error"), e.message); }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <View style={{ alignItems: "center", marginTop: space(16), marginBottom: space(8), gap: space(2) }}>
          <Txt size={56}>🌙</Txt>
          <Txt size={30} bold>{APP_NAME}</Txt>
          <Txt muted>{t("appTagline")}</Txt>
        </View>
        <Input label={t("email")} value={email} onChangeText={setEmail} keyboardType="email-address"
          autoCapitalize="none" autoComplete="email" textContentType="emailAddress" style={{ textAlign: "left", writingDirection: "ltr" }} />
        <Button title={t("sendCode")} onPress={sendCode} loading={busy} />
        {canPasskey && features.passkeys ? (
          <>
            <Txt muted style={{ textAlign: "center" }}>{t("orPasskey")}</Txt>
            <Button title={t("signInPasskey")} icon="🔑" variant="secondary" onPress={passkey} disabled={busy} />
          </>
        ) : null}
        <Pressable onPress={() => setLocale(getLocale() === "ar" ? "en" : "ar")} style={{ alignSelf: "center", padding: space(4) }}>
          <Txt muted>🌐 {t("language")}</Txt>
        </Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}
