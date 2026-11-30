import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable } from "react-native";
import { Avatar, Badge, Button, Card, Input, Row, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { pickAndUploadAvatar } from "@/lib/avatar";
import { getLocale, setLocale, t } from "@/lib/i18n";
import { registerPasskey } from "@/lib/passkey";
import { callFn, supabase } from "@/lib/supabase";

export default function ProfileTab() {
  const { profile, session, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [uploading, setUploading] = useState(false);
  const [application, setApplication] = useState<{ status: string } | null>(null);

  useEffect(() => {
    setName(profile?.display_name ?? ""); setBio(profile?.bio ?? "");
    if (profile?.role === "user") {
      supabase.from("mofaser_applications").select("status").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(1)
        .then(({ data }) => setApplication(data?.[0] ?? null));
    }
  }, [profile]);

  async function save() {
    const { error } = await supabase.from("profiles").update({ display_name: name.trim(), bio: bio.trim() || null }).eq("id", profile!.id);
    if (error) return Alert.alert(t("error"), error.message);
    await refreshProfile();
    Alert.alert(t("saved"));
  }

  async function changePhoto() {
    setUploading(true);
    try { if (await pickAndUploadAvatar(profile!.id)) await refreshProfile(); }
    catch (e: any) { Alert.alert(t("error"), e.message); }
    finally { setUploading(false); }
  }

  async function addPasskey() {
    try { await registerPasskey(); Alert.alert(t("passkeyAdded")); }
    catch (e: any) { if (!/cancel/i.test(e.message)) Alert.alert(t("error"), e.message); }
  }

  function deleteAccount() {
    Alert.alert(t("deleteAccount"), t("deleteConfirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("deleteAccount"), style: "destructive", onPress: async () => {
        try { await callFn("account", { action: "delete_account" }); await supabase.auth.signOut(); }
        catch (e: any) { Alert.alert(t("error"), e.message); }
      } },
    ]);
  }

  function toggleLanguage() {
    const next = getLocale() === "ar" ? "en" : "ar";
    Alert.alert(`🌐 ${t("language")}`, t("languageChanged"), [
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
          <Pressable onPress={changePhoto} disabled={uploading} accessibilityRole="button" accessibilityLabel={t("changePhoto")}>
            <Avatar uri={profile?.avatar_url} name={profile?.display_name} size={64} />
            <Txt size={11} muted style={{ textAlign: "center" }}>{uploading ? "…" : t("changePhoto")}</Txt>
          </Pressable>
          <Txt size={13} muted style={{ flex: 1 }}>{session?.user.email}</Txt>
          <Badge text={t((profile?.role ?? "user") as any)} tone="accent" />
        </Row>
      </Card>
      <Input label={t("displayName")} value={name} onChangeText={setName} />
      {profile?.role !== "user" ? <Input label={t("bio")} value={bio} onChangeText={setBio} multiline /> : null}
      <Button title={t("save")} onPress={save} />

      {profile?.role === "user" ? (
        application?.status === "pending"
          ? <Badge text={t("applicationPending")} tone="accent" />
          : <Button title={t("becomeMofaser")} icon="✨" variant="secondary" onPress={() => router.push("/apply")} />
      ) : null}
      <Button title={t("notifications")} icon="🔔" variant="secondary" onPress={() => router.push("/notifications")} />
      <Button title={t("support")} icon="🛟" variant="secondary" onPress={() => router.push("/support")} />
      <Button title={t("addPasskey")} icon="🔑" variant="secondary" onPress={addPasskey} />
      <Button title={`🌐 ${t("language")}`} variant="secondary" onPress={toggleLanguage} />
      <Button title={t("signOut")} variant="ghost" onPress={() => supabase.auth.signOut()} />
      <Button title={t("deleteAccount")} variant="ghost" onPress={deleteAccount} />
      <Txt muted size={12} style={{ textAlign: "center" }}>{t("disclaimer")}</Txt>
    </Screen>
  );
}
