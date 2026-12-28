import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, View } from "react-native";
import { Seo } from "@/components/Seo";
import { AppleSignInButton } from "@/components/AppleSignInButton";
import { LegalLink } from "@/components/LegalDoc";
import { Button, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { getLocale, setLocale, t } from "@/lib/i18n";
import { appleSignInAvailable, signInWithApple } from "@/lib/apple";
import { signInWithGoogle } from "@/lib/google";
import { passkeySupported, signInWithPasskey } from "@/lib/passkey";
import { normalizePhone } from "@/lib/phone";
import { supabase } from "@/lib/supabase";
import { softShadow, space, useTheme } from "@/lib/theme";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";

/** Sign-in screen: `/sign-in` everywhere, and `/` on native (the web shows the landing page there). */
export function SignIn() {
  const c = useTheme();
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const [busy, setBusy] = useState(false);
  const [canPasskey, setCanPasskey] = useState(false);
  const [canApple, setCanApple] = useState(false);
  const { features } = useFeatures();

  useEffect(() => {
    try { setCanPasskey(passkeySupported()); } catch { setCanPasskey(false); }
    appleSignInAvailable().then(setCanApple, () => setCanApple(false));
  }, []);
  const showApple = canApple && features.apple_signin;

  /** Runs a sign-in step; a network failure shows a message instead of crashing. */
  async function attempt(fn: () => Promise<{ error: { message: string } | null }>): Promise<boolean> {
    setBusy(true);
    try {
      const { error } = await fn();
      if (error) { Alert.alert(t("error"), t(dbErrorKey(error.message))); return false; }
      return true;
    } catch {
      Alert.alert(t("error"), t("networkError"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return Alert.alert(t("error"), t("email"));
    if (!(await attempt(() => supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } })))) return;
    router.push({ pathname: "/verify", params: { email: e } });
  }

  async function sendPhoneCode(channel: "whatsapp" | "sms") {
    const p = normalizePhone(phone);
    if (!p) return Alert.alert(t("error"), t("phoneInvalid"));
    if (!(await attempt(() => supabase.auth.signInWithOtp({ phone: p, options: { channel, shouldCreateUser: true } })))) return;
    router.push({ pathname: "/verify", params: { phone: p, channel } });
  }

  async function passkey() {
    setBusy(true);
    try { await signInWithPasskey(); } catch (e: any) { if (!/cancel/i.test(e?.message)) Alert.alert(t("error"), t(dbErrorKey(e?.message))); }
    setBusy(false);
  }

  async function apple() {
    setBusy(true);
    try { await signInWithApple(); } catch (e: any) { Alert.alert(t("error"), t(dbErrorKey(e?.message))); }
    setBusy(false);
  }

  async function google() {
    setBusy(true);
    try { await signInWithGoogle(); } catch (e: any) { Alert.alert(t("error"), t(dbErrorKey(e?.message))); }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Seo title={t("signIn")} path="/sign-in" noindex />
      <Screen>
        <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ alignItems: "center", marginTop: space(10), marginBottom: space(4), gap: space(2), borderRadius: 32, paddingVertical: space(8), paddingHorizontal: space(5) }}>
          <View style={{ borderRadius: 30, ...softShadow(c) }}>
            <Image source={require("../../assets/logo.png")} style={{ width: 112, height: 112, borderRadius: 26 }} contentFit="contain"
              accessibilityElementsHidden importantForAccessibility="no" />
          </View>
          <Txt bold size={26} accessibilityRole="header" style={{ color: c.heroText, textAlign: "center" }}>{t("brandName")}</Txt>
          <Txt style={{ color: c.heroText, textAlign: "center", opacity: 0.85 }}>{t("signInWelcome")}</Txt>
        </LinearGradient>
        {features.phone_signin ? (
          <Row style={{ justifyContent: "center" }}>
            <Chip icon="phone-portrait-outline" text={t("phoneNumber")} selected={mode === "phone"} onPress={() => setMode("phone")} />
            <Chip icon="mail-outline" text={t("email")} selected={mode === "email"} onPress={() => setMode("email")} />
          </Row>
        ) : null}
        {features.phone_signin && mode === "phone" ? (
          <>
            <Input label={t("phoneNumber")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="05XXXXXXXX / +44…"
              autoComplete="tel" textContentType="telephoneNumber" style={{ textAlign: "left", writingDirection: "ltr" }} />
            <Txt muted size={12}>{t("phoneHint")}</Txt>
            <Button title={t("sendCodeWhatsapp")} onPress={() => sendPhoneCode("whatsapp")} loading={busy} />
            <Button title={t("sendCodeSms")} variant="ghost" onPress={() => sendPhoneCode("sms")} disabled={busy} />
          </>
        ) : (
          <>
            <Input label={t("email")} value={email} onChangeText={setEmail} keyboardType="email-address"
              autoCapitalize="none" autoComplete="email" textContentType="emailAddress" style={{ textAlign: "left", writingDirection: "ltr" }} />
            <Button title={t("sendCode")} onPress={sendCode} loading={busy} />
          </>
        )}
        {showApple || features.google_signin || (canPasskey && features.passkeys) ? <Txt muted style={{ textAlign: "center" }}>{t("or")}</Txt> : null}
        {showApple ? <AppleSignInButton onPress={() => { if (!busy) apple(); }} /> : null}
        {features.google_signin ? <Button title={t("signInGoogle")} variant="secondary" onPress={google} disabled={busy} /> : null}
        {canPasskey && features.passkeys ? <Button title={t("signInPasskey")} icon="key-outline" variant="secondary" onPress={passkey} disabled={busy} /> : null}
        <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4), paddingVertical: space(2) }}>
          <LegalLink icon="globe-outline" text={t("language")} onPress={() => setLocale(getLocale() === "ar" ? "en" : "ar")} />
          {Platform.OS === "web" ? <LegalLink icon="home-outline" text={t("home")} onPress={() => router.navigate("/")} /> : null}
        </Row>
        <Txt muted size={12} style={{ textAlign: "center" }}>{t("legalAgree")}</Txt>
        <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4) }}>
          <LegalLink icon="document-text-outline" text={t("termsOfUse")} onPress={() => router.push("/terms")} />
          <LegalLink icon="shield-checkmark-outline" text={t("privacyPolicy")} onPress={() => router.push("/privacy")} />
        </Row>
      </Screen>
    </KeyboardAvoidingView>
  );
}
