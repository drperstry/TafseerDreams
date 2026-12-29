import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { Badge, Card, Chip, Empty, Hero, Input, LoadError, Row, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { isRTL, t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { ARABIC_LETTERS, SYMBOLS_PAGE, symbolText, type DreamSymbol } from "@/lib/symbols";
import { space, useTheme } from "@/lib/theme";

/**
 * Searchable A–Z list of dream symbols (one RPC per page; search is debounced).
 * `admin` shows drafts too (RLS lets admins see them) and opens the editor.
 */
export function SymbolsList({ admin, header, initialQuery = "" }: { admin?: boolean; header?: ReactNode; initialQuery?: string }) {
  const c = useTheme();
  const [q, setQ] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [letter, setLetter] = useState<string | null>(null);
  const [rows, setRows] = useState<DreamSymbol[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [moreError, setMoreError] = useState<TKey | null>(null);
  const shown = useRef(""); // the search + letter the rows on screen belong to
  const reqId = useRef(0);
  const loadingMore = useRef(false);

  // Debounce typing: one request 300 ms after the last keystroke.
  useEffect(() => {
    const h = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(h);
  }, [q]);

  const fetchPage = useCallback(async (off: number) => {
    const { data, error } = await supabase.rpc("search_symbols", { q: query || null, letter, lim: SYMBOLS_PAGE, off });
    if (error) return { error: dbErrorKey(error.message) };
    return { page: (data as DreamSymbol[] | null) ?? [] };
  }, [query, letter]);

  const load = useCallback(async () => {
    const my = ++reqId.current;
    setRefreshing(true);
    const { page, error } = await fetchPage(0);
    if (my !== reqId.current) return; // a newer search already started
    setRefreshing(false);
    setMoreError(null);
    setLoadError(error ?? null);
    const key = `${letter ?? ""}|${query}`;
    if (page) { setRows(page); setHasMore(page.length === SYMBOLS_PAGE); }
    else if (shown.current !== key) setRows([]); // rows of another search; otherwise keep what is on screen
    shown.current = key;
  }, [fetchPage, letter, query]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function loadMore() {
    if (!hasMore || loadingMore.current || !rows.length) return;
    loadingMore.current = true;
    const my = reqId.current;
    const { page, error } = await fetchPage(rows.length);
    loadingMore.current = false;
    if (my !== reqId.current) return; // a newer search already started
    setMoreError(error ?? null);
    if (!page) return;
    setHasMore(page.length === SYMBOLS_PAGE);
    setRows((prev) => [...prev, ...page.filter((p) => !prev.some((x) => x.id === p.id))]);
  }

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={rows}
      keyExtractor={(s) => s.id}
      refreshing={refreshing}
      onRefresh={load}
      onEndReached={() => { if (!moreError) loadMore(); /* after a failure only the retry button asks again */ }}
      onEndReachedThreshold={0.4}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: space(3) }}>
          {header ?? (
            <Hero title={t("symbolsTitle")} subtitle={t("symbolsSubtitle")}>
              <Input placeholder={t("symbolsSearch")} value={q} onChangeText={setQ} accessibilityLabel={t("symbolsSearch")}
                returnKeyType="search" autoCorrect={false} />
            </Hero>
          )}
          {header ? <Input placeholder={t("symbolsSearch")} value={q} onChangeText={setQ} accessibilityLabel={t("symbolsSearch")} autoCorrect={false} /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
            <Chip text={t("symbolsAll")} selected={!letter} onPress={() => setLetter(null)} />
            {ARABIC_LETTERS.map((l) => (
              <Chip key={l} text={l} selected={letter === l} onPress={() => setLetter(letter === l ? null : l)} />
            ))}
          </ScrollView>
          <LoadError error={loadError} onRetry={load} />
        </View>
      }
      ListFooterComponent={<LoadError error={moreError} onRetry={loadMore} />}
      ListEmptyComponent={refreshing || loadError ? undefined : <Empty text={query || letter ? t("symbolsNoResults") : t("symbolsEmpty")} />}
      renderItem={({ item }) => {
        const { name, meaning } = symbolText(item);
        return (
          <Card accessibilityLabel={name}
            {...(admin ? { onPress: () => router.push({ pathname: "/admin/symbol", params: { id: item.id } }) } : { href: `/symbols/${item.id}` as const })}>
            <Row style={{ justifyContent: "space-between" }}>
              <Row style={{ flex: 1 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
                  <Txt bold style={{ color: c.primary }}>{item.letter}</Txt>
                </View>
                <Txt bold size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Txt>
              </Row>
              {admin && !item.published ? <Badge text={t("symbolDraft")} tone="accent" /> : null}
              <Ionicons name={isRTL() ? "chevron-back" : "chevron-forward"} size={18} color={c.muted} />
            </Row>
            <Txt muted numberOfLines={2}>{meaning}</Txt>
          </Card>
        );
      }}
    />
  );
}
