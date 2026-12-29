import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, Share, View } from "react-native";
import { Seo } from "@/components/Seo";
import { Avatar, Badge, Button, Card, Empty, LoadError, Row, Screen, Txt, Verified } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { FEED_COLS, type FeedPost } from "@/lib/feed";
import { dateTime } from "@/lib/format";
import { isRTL, t, type TKey } from "@/lib/i18n";
import { absUrl, breadcrumbLd, clip, SITE_NAME } from "@/lib/seo";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";

export default function FeedPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile } = useAuth();
  const c = useTheme();
  const isAdmin = profile?.role === "admin";
  const [p, setP] = useState<FeedPost | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("public_dreams").select(FEED_COLS).eq("id", id).maybeSingle();
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    const post = data as unknown as FeedPost | null;
    setP(post);
    setLoaded(true);
    // The dreamer owns the post when they own its order (the dreamer id itself is never exposed).
    if (post && profile) {
      const { data: o } = await supabase.from("orders").select("id").eq("id", post.order_id).eq("user_id", profile.id).maybeSingle();
      setMine(!!o);
    }
  }, [id, profile]);
  useEffect(() => { load(); }, [load]);

  async function review(approve: boolean) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("review_public_dream", { pid: id, approve });
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }

  function withdraw() {
    Alert.alert(t("feedWithdraw"), t("feedWithdrawConfirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("feedWithdraw"), style: "destructive", onPress: async () => {
        const { error } = await supabase.rpc("delete_my_public_dream", { pid: id });
        if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
        router.back();
      } },
    ]);
  }

  if (!p) {
    return (
      <Screen>
        <Seo title={t("feedTitle")} description={t("seoFeedDesc")} noindex={loaded || !!loadError} />
        <LoadError error={loadError} onRetry={load} />
        {loadError ? null : loaded ? <Empty text={t("feedEmpty")} /> : <Txt muted>…</Txt>}
      </Screen>
    );
  }
  const path = `/feed/${p.id}`;

  return (
    <Screen onRefresh={load}>
      <Seo
        title={t("seoFeedPostTitle", { text: clip(p.dream_text, 50) })}
        description={clip(`${t("theDream")}: ${p.dream_text}`)}
        path={path}
        type="article"
        noindex={p.status !== "approved"}
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: clip(p.dream_text, 110),
            articleBody: `${p.dream_text}\n\n${p.interpretation}`,
            inLanguage: "ar",
            url: absUrl(path),
            ...(p.published_at ? { datePublished: p.published_at } : {}),
            ...(p.mofaser ? { author: { "@type": "Person", name: p.mofaser.display_name, url: absUrl(`/mofaser/${p.mofaser.id}`) } } : {}),
            publisher: { "@id": absUrl("/") + "#organization" },
          },
          breadcrumbLd([{ name: SITE_NAME, path: "/" }, { name: t("feedTitle"), path: "/feed" }, { name: clip(p.dream_text, 50), path }]),
        ]}
      />
      <LoadError error={loadError} onRetry={load} />
      {p.status !== "approved" ? <Badge text={t(`feedStatus_${p.status}`)} tone={p.status === "rejected" ? "danger" : "accent"} /> : null}

      <Card>
        <Row gap={1}>
          <Ionicons name="reader-outline" size={16} color={c.muted} />
          <Txt muted size={13}>{t("theDream")}</Txt>
        </Row>
        <Txt size={17} selectable>{p.dream_text}</Txt>
      </Card>
      <Card style={{ backgroundColor: c.primarySoft }}>
        <Row gap={1}>
          <Ionicons name="book-outline" size={16} color={c.primary} />
          <Txt size={13} bold style={{ color: c.primary }}>{t("theInterpretation")}</Txt>
        </Row>
        <Txt selectable>{p.interpretation}</Txt>
        {p.published_at ? <Txt muted size={12}>{dateTime(p.published_at)}</Txt> : null}
      </Card>

      {p.status === "approved" ? (
        <Row style={{ justifyContent: "flex-end" }}>
          <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={t("share")}
            onPress={() => Share.share({ message: `${t("feedTitle")}\n\n${t("theDream")}: ${p.dream_text}\n\n${t("theInterpretation")}: ${p.interpretation}` })}>
            <Ionicons name="share-social-outline" size={22} color={c.primary} />
          </Pressable>
        </Row>
      ) : null}

      {p.mofaser ? (
        <Card href={`/mofaser/${p.mofaser.id}`} accessibilityLabel={p.mofaser.display_name}>
          <Txt muted size={12}>{t("interpretedBy")}</Txt>
          <Row gap={3}>
            <Avatar uri={p.mofaser.avatar_url} name={p.mofaser.display_name} size={48} />
            <View style={{ flex: 1 }}>
              <Row><Txt bold>{p.mofaser.display_name}</Txt>{p.mofaser.is_verified ? <Verified size={16} /> : null}</Row>
              <Txt muted size={13}>{t("askThisInterpreter")}</Txt>
            </View>
            <Ionicons name={isRTL() ? "chevron-back" : "chevron-forward"} size={20} color={c.muted} />
          </Row>
        </Card>
      ) : null}

      {mine ? <Button title={t("feedWithdraw")} variant="danger" onPress={withdraw} /> : null}
      {!session ? <Button title={t("signInToAsk")} onPress={() => router.navigate("/sign-in")} /> : null}
      {isAdmin && p.status === "pending" ? (
        <Row>
          <Button title={t("publish")} style={{ flex: 1 }} onPress={() => review(true)} loading={busy} />
          <Button title={t("reject")} variant="danger" style={{ flex: 1 }} onPress={() => review(false)} disabled={busy} />
        </Row>
      ) : null}
      <Txt muted size={12} style={{ textAlign: "center" }}>{t("feedAnonymousNote")}</Txt>
    </Screen>
  );
}
