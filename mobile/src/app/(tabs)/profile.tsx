import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { LegalLink } from "@/components/LegalDoc";
import { Avatar, Badge, Button, Card, Chip, Input, Row, Screen, Txt, Toggle } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { FONT_SCALES, setFontScale, useFontScaleKey, type FontScaleKey } from "@/lib/fontScale";
import { useAuth } from "@/lib/auth";
import { useFeatures } from "@/lib/features";
import { getLocale, setLocale, t } from "@/lib/i18n";
import { toLatinDigits } from "@/lib/format";
import { registerPasskey } from "@/lib/passkey";
import { unregisterPush } from "@/lib/push";
import { callFn, supabase } from "@/lib/supabase";
import { space } from "@/lib/theme";

export default function ProfileTab() {
  const { profile, session, refreshProfile } = useAuth();
  const { features } = useFeatures();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [years, setYears] = useState(profile?.years_experience?.toString() ?? "");
  const [hours, setHours] = useState(profile?.contact_hours ?? "");
  const [freeQuota, setFreeQuota] = useState(profile?.daily_free_quota?.toString() ?? "");
  const [allowFeed, setAllowFeed] = useState(profile?.allow_public_feed ?? true);
  const [application, setApplication] = useState<{ status: string } | null>(null);
  const fontScale = useFontScaleKey();

  useEffect(() => {
    setName(profile?.display_name ?? ""); setBio(profile?.bio ?? "");
    setYears(profile?.years_experience?.toString() ?? ""); setHours(profile?.contact_hours ?? "");
    setFreeQuota(profile?.daily_free_quota?.toString() ?? "");
    setAllowFeed(profile?.allow_public_feed ?? true);
    if (profile?.role === "user") {
      supabase.from("mofaser_applications").select("status").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(1)
        .then(({ data }) => setApplication(data?.[0] ?? null));
    }
  }, [profile]);

  async function save() {
    const extra = profile?.role === "user" ? {} : {
      years_experience: years.trim() ? Math.min(80, Math.max(0, parseInt(toLatinDigits(years), 10) || 0)) : null,
      contact_hours: hours.trim() || null,
      // empty or 0 = no daily cap on free requests
      daily_free_quota: Math.min(500, parseInt(toLatinDigits(freeQuota), 10) || 0) || null,
      allow_public_feed: allowFeed,
    };
    const { error } = await supabase.from("profiles").update({ display_name: name.trim(), bio: bio.trim() || null, ...extra }).eq("id", profile!.id);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    await refreshProfile();
    Alert.alert(t("saved"));
  }

  async function addPasskey() {
    try { await registerPasskey(); Alert.alert(t("passkeyAdded")); }
    catch (e: any) { if (!/cancel/i.test(e.message)) Alert.alert(t("error"), t(dbErrorKey(e?.message))); }
  }

  function deleteAccount() {
    Alert.alert(t("deleteAccount"), t("deleteConfirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("deleteAccount"), style: "destructive", onPress: async () => {
        try { await callFn("account", { action: "delete_account" }); await unregisterPush().catch(() => {}); await supabase.auth.signOut(); }
        catch (e: any) { Alert.alert(t("error"), t(dbErrorKey(e?.message))); }
      } },
    ]);
  }

  function toggleLanguage() {
    const next = getLocale() === "ar" ? "en" : "ar";
    Alert.alert(t("language"), t("languageChanged"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("ok"), onPress: async () => {
        // saved on the profile so server-side notifications can follow the user's language
        await supabase.from("profiles").update({ locale: next }).eq("id", profile!.id);
        await setLocale(next);
      } },
    ]);
  }

  return (
    <Screen>
      <Card>
        <Row gap={3}>
          <Avatar uri={profile?.avatar_url} name={profile?.display_name} size={64} />
          <Txt size={13} muted style={{ flex: 1 }}>{session?.user.email}</Txt>
          <Badge text={t((profile?.role ?? "user") as any)} tone="accent" />
        </Row>
      </Card>
      <Input label={t("displayName")} value={name} onChangeText={setName} />
      {profile?.role !== "user" ? (
        <>
          <Input label={t("aboutMofaser")} value={bio} onChangeText={setBio} multiline placeholder={t("bioPlaceholder")} />
          <Input label={t("yearsExperience")} value={years} onChangeText={setYears} keyboardType="number-pad" maxLength={2} />
          <Input label={t("contactHours")} value={hours} onChangeText={setHours} placeholder={t("contactHoursExample")} maxLength={200} />
          <Input label={t("dailyFreeQuota")} value={freeQuota} onChangeText={setFreeQuota} keyboardType="number-pad" maxLength={3} placeholder={t("dailyFreeQuotaHint")} />
          {features.public_feed ? (
            <Card>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt style={{ flex: 1 }}>{t("allowPublicFeed")}</Txt>
                <Toggle value={allowFeed} onValueChange={setAllowFeed} accessibilityLabel={t("allowPublicFeed")} />
              </Row>
              <Txt muted size={12}>{t("allowPublicFeedHint")}</Txt>
            </Card>
          ) : null}
        </>
      ) : null}
      <Button title={t("save")} onPress={save} />

      {profile?.role === "user" && (features.mofaser_applications || application?.status === "pending") ? (
        application?.status === "pending"
          ? <Badge text={t("applicationPending")} tone="accent" />
          : <Button title={t("becomeMofaser")} icon="school-outline" variant="secondary" onPress={() => router.push("/apply")} />
      ) : null}
      <Button title={t("notifications")} icon="notifications-outline" variant="secondary" onPress={() => router.push("/notifications")} />
      <Button title={t("support")} icon="help-buoy-outline" variant="secondary" onPress={() => router.push("/support")} />
      {features.complaints ? <Button title={t("complaints")} icon="mail-unread-outline" variant="secondary" onPress={() => router.push("/complaints")} /> : null}
      <Button title={t("blockedUsers")} variant="secondary" onPress={() => router.push("/blocked")} />
      {features.passkeys ? <Button title={t("addPasskey")} icon="key-outline" variant="secondary" onPress={addPasskey} /> : null}
      <Card>
        <Txt bold>{t("textSize")}</Txt>
        <Row style={{ flexWrap: "wrap" }}>
          {(Object.keys(FONT_SCALES) as FontScaleKey[]).map((k) => (
            <Chip key={k} text={t(`textSize_${k}`)} selected={fontScale === k} onPress={() => setFontScale(k)} />
          ))}
        </Row>
        <Txt muted>{t("textSizePreview")}</Txt>
      </Card>
      <Button title={t("language")} icon="globe-outline" variant="secondary" onPress={toggleLanguage} />
      <Button title={t("signOut")} variant="ghost" onPress={async () => { await unregisterPush(); await supabase.auth.signOut(); }} />
      <Button title={t("deleteAccount")} variant="ghost" onPress={deleteAccount} />
      <Row style={{ justifyContent: "center", flexWrap: "wrap", gap: space(4) }}>
        <LegalLink icon="document-text-outline" text={t("termsOfUse")} onPress={() => router.push("/terms")} />
        <LegalLink icon="shield-checkmark-outline" text={t("privacyPolicy")} onPress={() => router.push("/privacy")} />
        <LegalLink icon="help-circle-outline" text={t("helpTitle")} onPress={() => router.push("/help")} />
      </Row>
      <Txt muted size={12} style={{ textAlign: "center" }}>{t("disclaimer")}</Txt>
    </Screen>
  );
}
