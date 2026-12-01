import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { Avatar, Badge, Card, Empty, Hero, Row, Txt, Verified } from "@/components/ui";
import { FEED_COLS, FEED_PAGE, type FeedPost } from "@/lib/feed";
import { timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export function FeedCard({ p }: { p: FeedPost }) {
  const c = useTheme();
  return (
    <Card onPress={() => router.push(`/feed/${p.id}`)}>
      <Row style={{ justifyContent: "space-between" }}>
        <Row style={{ flex: 1 }}>
          <Avatar uri={p.mofaser?.avatar_url} name={p.mofaser?.display_name} size={32} />
          <Txt bold size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{p.mofaser?.display_name}</Txt>
          {p.mofaser?.is_verified ? <Verified size={14} /> : null}
        </Row>
        {p.status !== "approved" ? <Badge text={t(`feedStatus_${p.status}`)} tone={p.status === "rejected" ? "danger" : "accent"} />
          : <Txt muted size={12}>{timeAgo(p.published_at ?? p.created_at)}</Txt>}
      </Row>
      <Row gap={1}>
        <Ionicons name="moon-outline" size={14} color={c.muted} />
        <Txt muted size={12}>{t("theDream")}</Txt>
      </Row>
      <Txt numberOfLines={3}>{p.dream_text}</Txt>
      <View style={{ backgroundColor: c.primarySoft, borderRadius: 14, padding: space(3), gap: 2 }}>
        <Row gap={1}>
          <Ionicons name="book-outline" size={14} color={c.primary} />
          <Txt size={12} bold style={{ color: c.primary }}>{t("theInterpretation")}</Txt>
        </Row>
        <Txt numberOfLines={3}>{p.interpretation}</Txt>
      </View>
    </Card>
  );
}

/** Paginated feed of interpreted dreams: approved (public) or pending (admin review). */
export function FeedList({ status = "approved", showHero }: { status?: "approved" | "pending"; showHero?: boolean }) {
  const c = useTheme();
  const [rows, setRows] = useState<FeedPost[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const loadingMore = useRef(false);

  const fetchPage = useCallback(async (from: number) => {
    let q = supabase.from("public_dreams").select(FEED_COLS).eq("status", status);
    q = status === "pending" ? q.order("created_at", { ascending: true }) : q.order("published_at", { ascending: false });
    const { data } = await q.range(from, from + FEED_PAGE - 1);
    const page = (data as unknown as FeedPost[]) ?? [];
    setHasMore(page.length === FEED_PAGE);
    return page;
  }, [status]);

  const load = useCallback(async () => {
    setRefreshing(true);
    setRows(await fetchPage(0));
    setRefreshing(false);
  }, [fetchPage]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function loadMore() {
    if (!hasMore || loadingMore.current || !rows.length) return;
    loadingMore.current = true;
    const page = await fetchPage(rows.length);
    setRows((prev) => [...prev, ...page.filter((p) => !prev.some((x) => x.id === p.id))]);
    loadingMore.current = false;
  }

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={rows}
      keyExtractor={(p) => p.id}
      refreshing={refreshing}
      onRefresh={load}
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={showHero ? <Hero title={t("feedTitle")} subtitle={t("feedSubtitle")} /> : undefined}
      ListEmptyComponent={<Empty text={status === "pending" ? t("feedPendingEmpty") : t("feedEmpty")} />}
      renderItem={({ item }) => <FeedCard p={item} />}
    />
  );
}
