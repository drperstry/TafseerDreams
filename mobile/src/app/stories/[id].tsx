import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, Share, View } from "react-native";
import { Avatar, Badge, Button, Card, Empty, LoadError, Row, Screen, Txt, Verified, IconText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { dateTime } from "@/lib/format";
import { isRTL, t, type TKey } from "@/lib/i18n";
import { STORY_COLS, type Story } from "@/lib/stories";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export default function StoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { features } = useFeatures();
  const c = useTheme();
  const isAdmin = profile?.role === "admin";
  const [s, setS] = useState<Story | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [mine, setMine] = useState(false);
  const [fav, setFav] = useState(false);

  const load = useCallback(async () => {
    const [story, f] = await Promise.all([
      supabase.from("fulfilled_stories").select(STORY_COLS).eq("id", id).maybeSingle(),
      supabase.from("story_favorites").select("story_id").eq("story_id", id).eq("user_id", profile!.id).maybeSingle(),
    ]);
    const error = story.error ?? f.error;
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setLoaded(true);
    const st = story.data as unknown as Story | null;
    setS(st);
    setFav(!!f.data);
    // The dreamer owns the story when they own its order (the dreamer id itself is never exposed).
    if (st) {
      const { data } = await supabase.from("orders").select("id").eq("id", st.order_id).eq("user_id", profile!.id).maybeSingle();
      setMine(!!data);
    }
  }, [id, profile]);

  useEffect(() => { load(); }, [load]);
  // One call per story per reader; SQL ignores repeats and the author's own views.
  useEffect(() => { supabase.rpc("record_story_read", { sid: id }).then(() => {}); }, [id]);

  async function toggleFav() {
    if (!s) return;
    const { error } = fav
      ? await supabase.from("story_favorites").delete().eq("story_id", s.id).eq("user_id", profile!.id)
      : await supabase.from("story_favorites").insert({ story_id: s.id, user_id: profile!.id });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    setFav(!fav);
    setS({ ...s, favorites_count: s.favorites_count + (fav ? -1 : 1) });
  }

  async function review(approve: boolean) {
    const { error } = await supabase.rpc("review_fulfilled_story", { sid: id, approve });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }

  function withdraw() {
    Alert.alert(t("storyWithdraw"), t("storyWithdrawConfirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("storyWithdraw"), style: "destructive", onPress: async () => {
        const { error } = await supabase.rpc("delete_my_story", { sid: id });
        if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
        router.back();
      } },
    ]);
  }

  if (!s) {
    return (
      <Screen>
        <LoadError error={loadError} onRetry={load} />
        {loadError ? null : loaded ? <Empty text={t("storiesEmpty")} /> : <Txt muted>…</Txt>}
      </Screen>
    );
  }

  return (
    <Screen onRefresh={load}>
      <Stack.Screen options={{ title: t("storiesTitle") }} />
      <LoadError error={loadError} onRetry={load} />
      {s.status !== "approved" ? <Badge text={t(`storyStatus_${s.status}`)} tone={s.status === "rejected" ? "danger" : "accent"} /> : null}

      <Card>
        <IconText icon="reader-outline" muted size={13}>{t("theDream")}</IconText>
        <Txt size={17}>{s.dream_text}</Txt>
      </Card>
      {s.interpretation ? (
        <Card style={{ backgroundColor: c.primarySoft }}>
          <IconText icon="book-outline" size={13} bold color={c.primary}>{t("whatInterpreterSaid")}</IconText>
          <Txt>{s.interpretation}</Txt>
        </Card>
      ) : null}
      <Card style={{ backgroundColor: c.successSoft }}>
        <IconText icon="checkmark-done-outline" size={13} bold color={c.success}>{t("howItCameTrue")}</IconText>
        <Txt size={17}>{s.fulfillment}</Txt>
        {s.published_at ? <Txt muted size={12}>{dateTime(s.published_at)}</Txt> : null}
      </Card>

      <Row style={{ justifyContent: "space-between" }}>
        <Row gap={4}>
          <Row gap={1}><Ionicons name="eye-outline" size={18} color={c.muted} /><Txt muted>{s.reads_count} {t("reads")}</Txt></Row>
          <Pressable onPress={toggleFav} disabled={s.status !== "approved" || mine || !features.fulfilled_stories} hitSlop={10}
            accessibilityRole="button" accessibilityLabel={fav ? t("unfavorite") : t("addFavorite")}>
            <Row gap={1}>
              <Ionicons name={fav ? "heart" : "heart-outline"} size={20} color={fav ? c.danger : c.muted} />
              <Txt muted>{s.favorites_count} {t("favorites")}</Txt>
            </Row>
          </Pressable>
        </Row>
        {s.status === "approved" ? (
          <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={t("share")}
            onPress={() => Share.share({ message: `${t("storiesTitle")}\n\n${t("theDream")}: ${s.dream_text}\n\n${t("howItCameTrue")}: ${s.fulfillment}` })}>
            <Ionicons name="share-social-outline" size={22} color={c.primary} />
          </Pressable>
        ) : null}
      </Row>

      {s.mofaser ? (
        <Card onPress={() => router.push(`/mofaser/${s.mofaser!.id}`)}>
          <Txt muted size={12}>{t("interpretedBy")}</Txt>
          <Row gap={3}>
            <Avatar uri={s.mofaser.avatar_url} name={s.mofaser.display_name} size={48} />
            <View style={{ flex: 1 }}>
              <Row><Txt bold>{s.mofaser.display_name}</Txt>{s.mofaser.is_verified ? <Verified size={16} /> : null}</Row>
              <Txt muted size={13}>{t("askThisInterpreter")}</Txt>
            </View>
            <Ionicons name={isRTL() ? "chevron-back" : "chevron-forward"} size={20} color={c.muted} />
          </Row>
        </Card>
      ) : null}

      {mine ? (
        <Row>
          <Button title={t("edit")} variant="secondary" style={{ flex: 1 }}
            onPress={() => router.push({ pathname: "/stories/share", params: { orderId: s.order_id } })} />
          <Button title={t("storyWithdraw")} variant="danger" style={{ flex: 1 }} onPress={withdraw} />
        </Row>
      ) : null}
      {isAdmin && s.status === "pending" ? (
        <Row>
          <Button title={t("publish")} style={{ flex: 1 }} onPress={() => review(true)} />
          <Button title={t("reject")} variant="danger" style={{ flex: 1 }} onPress={() => review(false)} />
        </Row>
      ) : null}
      <Txt muted size={12} style={{ textAlign: "center" }}>{t("storyAnonymousNote")}</Txt>
    </Screen>
  );
}
