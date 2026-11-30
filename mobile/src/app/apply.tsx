import { router } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Input, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function Apply() {
  const { profile } = useAuth();
  const [bio, setBio] = useState("");
  const [specialties, setSpecialties] = useState("");
  const [experience, setExperience] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (bio.trim().length < 20) return Alert.alert(t("applyBio"));
    setBusy(true);
    const { error } = await supabase.from("mofaser_applications").insert({
      user_id: profile!.id,
      bio: bio.trim(),
      experience: experience.trim() || null,
      specialties: specialties.split(/[,،]/).map((s) => s.trim()).filter(Boolean),
    });
    setBusy(false);
    if (error) return Alert.alert(t("error"), error.message);
    Alert.alert(t("applicationSent"));
    router.back();
  }

  return (
    <Screen>
      <Txt muted>{t("becomeMofaser")}</Txt>
      <Input label={t("applyBio")} value={bio} onChangeText={setBio} multiline />
      <Input label={t("applySpecialties")} value={specialties} onChangeText={setSpecialties} placeholder="رؤى الزواج، الرؤى المبشرة، الكوابيس" />
      <Input label={t("applyExperience")} value={experience} onChangeText={setExperience} multiline />
      <Button title={t("send")} onPress={submit} loading={busy} />
    </Screen>
  );
}
