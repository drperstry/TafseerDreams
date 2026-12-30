import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Input, LoadError, Screen, Txt, IconText } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { t, type TKey } from "@/lib/i18n";
import { loadStoryForm } from "@/lib/story-form";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";

/** Dreamer shares how their dream came true (anonymous; published after review). */
export default function ShareStory() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { features } = useFeatures();
  const c = useTheme();
  const [dream, setDream] = useState("");
  const [interpretation, setInterpretation] = useState("");
  const [fulfillment, setFulfillment] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const form = await loadStoryForm(orderId);
      setDream(form.dream); setInterpretation(form.interpretation); setFulfillment(form.fulfillment);
      setLoaded(true);
    } catch (e) {
      setLoadError(dbErrorKey((e as Error)?.message));
    }
  }, [orderId]);
  useEffect(() => { load(); }, [load]);

  async function submit() {
    if (dream.trim().length < 10 || fulfillment.trim().length < 10) return Alert.alert(t("error"), t("storyRequired"));
    setBusy(true);
    const { data, error } = await supabase.rpc("share_fulfilled_story", {
      oid: orderId, dream: dream.trim(), interpretation_text: interpretation.trim() || null, fulfillment_text: fulfillment.trim(),
    });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    Alert.alert(t("storySent"));
    router.replace(`/stories/${data}`);
  }

  return (
    <Screen>
      <Card style={{ backgroundColor: c.primarySoft }}>
        <IconText icon="ribbon-outline" bold color={c.primary}>{t("shareStory")}</IconText>
        <Txt size={14}>{t("shareStoryIntro")}</Txt>
      </Card>
      <LoadError error={loadError} onRetry={load} />
      {!loaded ? (loadError ? null : <Txt muted>…</Txt>) : (
        <>
          <Input label={t("theDream")} value={dream} onChangeText={setDream} multiline maxLength={3000} />
          <Input label={`${t("whatInterpreterSaid")} (${t("optional")})`} value={interpretation} onChangeText={setInterpretation} multiline maxLength={3000} />
          <Input label={t("howItCameTrue")} value={fulfillment} onChangeText={setFulfillment} multiline maxLength={3000}
            placeholder={t("howItCameTrueHint")} />
          <Txt muted size={12}>{t("storyAnonymousNote")}</Txt>
          {features.fulfilled_stories ? <Button title={t("send")} onPress={submit} loading={busy} /> : <Txt muted>{t("featureOff")}</Txt>}
        </>
      )}
    </Screen>
  );
}
