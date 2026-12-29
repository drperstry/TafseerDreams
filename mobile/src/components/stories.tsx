import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { Avatar, Badge, Card, Chip, Empty, Hero, LoadError, Row, Txt, Verified, IconText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { timeAgo } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { STORY_COLS, type Story } from "@/lib/stories";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export function StoryCard({ s, compact }: { s: Story; compact?: boolean }) {
  const c = useTheme();
  return (
    <Card onPress={() => router.push(`/stories/${s.id}`)}>
      <Row style={{ justifyContent: "space-between" }}>
        <Row style={{ flex: 1 }}>
          <Avatar uri={s.mofaser?.avatar_url} name={s.mofaser?.display_name} size={32} />
          <Txt bold size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{s.mofaser?.display_name}</Txt>
          {s.mofaser?.is_verified ? <Verified size={14} /> : null}
        </Row>
        {s.status !== "approved" ? <Badge text={t(`storyStatus_${s.status}`)} tone={s.status === "rejected" ? "danger" : "accent"} />
          : <Txt muted size={12}>{timeAgo(s.published_at ?? s.created_at)}</Txt>}
      </Row>
      <IconText icon="reader-outline" muted size={12}>{t("theDream")}</IconText>
      <Txt numberOfLines={compact ? 2 : 3}>{s.dream_text}</Txt>
      <View style={{ backgroundColor: c.successSoft, borderRadius: 14, padding: space(3), gap: 2 }}>
        <IconText icon="checkmark-done-outline" size={12} bold color={c.success}>{t("howItCameTrue")}</IconText>
        <Txt numberOfLines={compact ? 2 : 3}>{s.fulfillment}</Txt>
      </View>
      <Row gap={4}>
        <Row gap={1}><Ionicons name="eye-outline" size={16} color={c.muted} /><Txt muted size={13}>{s.reads_count}</Txt></Row>
        <Row gap={1}><Ionicons name="heart-outline" size={16} color={c.muted} /><Txt muted size={13}>{s.favorites_count}</Txt></Row>
      </Row>
    </Card>
  );
}

type Sort = "recent" | "reads" | "favorites" | "mine" | "pending";

/** Public list of fulfilled-dream stories (optionally for one interpreter). */
export function StoriesList({ mofaserId, showHero }: { mofaserId?: string; showHero?: boolean }) {
  const { profile } = useAuth();
  const c = useTheme();
  const isAdmin = profile?.role === "admin";
  const [sort, setSort] = useState<Sort>("recent");
  const [rows, setRows] = useState<Story[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setRefreshing(true);
    let data: Story[] = [];
    let error: { message: string } | null = null;
    if (sort === "mine") {
      const res = await supabase.from("story_favorites").select(`created_at, fulfilled_stories(${STORY_COLS})`)
        .eq("user_id", profile!.id).order("created_at", { ascending: false }).limit(100);
      error = res.error;
      data = (res.data ?? []).map((r: any) => r.fulfilled_stories).filter(Boolean);
    } else {
      let q = supabase.from("fulfilled_stories").select(STORY_COLS).eq("status", sort === "pending" ? "pending" : "approved");
      if (mofaserId) q = q.eq("mofaser_id", mofaserId);
      q = sort === "reads" ? q.order("reads_count", { ascending: false })
        : sort === "favorites" ? q.order("favorites_count", { ascending: false })
        : sort === "pending" ? q.order("created_at", { ascending: true })
        : q.order("published_at", { ascending: false });
      const res = await q.limit(100);
      error = res.error;
      data = (res.data as unknown as Story[]) ?? [];
    }
    if (request !== latest.current) return; // another tab was chosen meanwhile
    setRefreshing(false);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setRows(data);
  }, [sort, mofaserId, profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function pick(next: Sort) {
    if (next === sort) return;
    setRows([]); // the old rows belong to the other tab
    setLoadError(null);
    setSort(next);
  }

  const sorts: Sort[] = ["recent", "reads", "favorites", ...(mofaserId ? [] : ["mine" as const]), ...(isAdmin && !mofaserId ? ["pending" as const] : [])];
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={rows}
      keyExtractor={(s) => s.id}
      refreshing={refreshing}
      onRefresh={load}
      ListHeaderComponent={
        <View style={{ gap: space(3) }}>
          {showHero ? <Hero title={t("storiesTitle")} subtitle={t("storiesSubtitle")} icon="ribbon" /> : null}
          <Row style={{ flexWrap: "wrap" }}>
            {sorts.map((k) => <Chip key={k} text={t(`storySort_${k}`)} selected={sort === k} onPress={() => pick(k)} />)}
          </Row>
          <LoadError error={loadError} onRetry={load} />
        </View>
      }
      ListEmptyComponent={loadError || refreshing ? undefined : <Empty text={t("storiesEmpty")} />}
      renderItem={({ item }) => <StoryCard s={item} />}
    />
  );
}
