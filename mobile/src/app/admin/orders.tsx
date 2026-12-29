import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Badge, Button, Card, Chip, Empty, Icon, Input, LoadError, Loading, Row, Screen, Txt } from "@/components/ui";
import { REQUEST_TABS, STATUS_TONE, tabCount, type RequestRow, type RequestTabKey } from "@/lib/admin";
import { dbErrorKey } from "@/lib/db-errors";
import { money, timeAgo } from "@/lib/format";
import { isRTL, serviceKindLabel, t, withinHoursLabel, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

const PAGE = 30;

// Admin › Requests: every order by status, with counts, search and paging.
export default function AdminRequests() {
  const c = useTheme();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<RequestTabKey>((REQUEST_TABS.find((x) => x.key === params.tab)?.key ?? "all") as RequestTabKey);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [moreError, setMoreError] = useState<TKey | null>(null);
  const shown = useRef(""); // the tab + search the rows on screen belong to
  const reqId = useRef(0);

  // Debounced search.
  useEffect(() => { const h = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(h); }, [q]);

  const load = useCallback(async (append = false) => {
    const id = ++reqId.current;
    const def = REQUEST_TABS.find((x) => x.key === tab)!;
    if (!append) setLoading(true);
    const [list, cnt] = await Promise.all([
      supabase.rpc("admin_search_orders", {
        statuses: def.statuses as string[] | null, q: term || null, overdue: "overdue" in def && def.overdue === true,
        bank_waiting: "bankWaiting" in def && def.bankWaiting === true, lim: PAGE, off: append ? rows.length : 0,
      }),
      append ? Promise.resolve({ data: null, error: null }) : supabase.rpc("admin_order_counts"),
    ]);
    if (id !== reqId.current) return; // a newer search replaced this one
    setLoading(false);
    const key = `${tab}|${term}`;
    if (cnt.data) setCounts(cnt.data as Record<string, number>);
    if (list.error) {
      if (append) return setMoreError(dbErrorKey(list.error.message));
      setMoreError(null);
      setLoadError(dbErrorKey(list.error.message));
      if (shown.current !== key) { shown.current = key; setRows([]); setMore(false); } // rows of another tab or search
      return; // otherwise keep what is on screen
    }
    shown.current = key;
    setMoreError(null);
    if (!append) setLoadError(cnt.error ? dbErrorKey(cnt.error.message) : null);
    const data = (list.data as RequestRow[]) ?? [];
    setRows((prev) => (append ? [...prev, ...data] : data));
    setMore(data.length === PAGE);
  }, [tab, term, rows.length]);

  useFocusEffect(useCallback(() => { load(false); }, [tab, term])); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen onRefresh={() => load(false)}>
      <Input placeholder={t("reqSearch")} value={q} onChangeText={setQ} autoCapitalize="none" accessibilityLabel={t("reqSearch")} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
        {REQUEST_TABS.map((x) => (
          <Chip key={x.key} text={counts ? `${t(x.label)} · ${tabCount(x, counts)}` : t(x.label)} selected={tab === x.key} onPress={() => setTab(x.key)} />
        ))}
      </ScrollView>
      <LoadError error={loadError} onRetry={() => load(false)} />
      {loading ? <View style={{ height: 120 }}><Loading /></View> : !rows.length ? (loadError ? null : <Empty text={t("reqNone")} />) : rows.map((o) => (
        <Card key={o.id} onPress={() => router.push(`/admin/order/${o.id}`)} accessibilityLabel={`${o.dreamer_name ?? ""}, ${o.interpreter_name ?? ""}`}>
          <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <Row gap={1.5} style={{ flexWrap: "wrap" }}>
              <Badge text={t(`status_${o.status}` as any)} tone={STATUS_TONE[o.status] ?? "muted"} />
              {o.is_overdue ? <Badge text={t("reqTabOverdue")} tone="danger" /> : null}
              {o.status === "pending_payment" && o.payment_method === "bank_transfer" && o.bank_submitted_at ? <Badge text={t("reqBankWaiting")} tone="accent" /> : null}
            </Row>
            <Txt muted size={12}>{timeAgo(o.created_at)}</Txt>
          </Row>
          <Txt bold numberOfLines={1}>{o.service_title ?? serviceKindLabel(o.service_kind)}</Txt>
          <Row gap={1.5}>
            <Icon name="person-outline" size={14} color={c.muted} />
            <Txt muted size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{`${o.dreamer_name ?? "—"}  ${isRTL() ? "←" : "→"}  ${o.interpreter_name ?? "—"}`}</Txt>
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt size={13}>{money(o.price_cents, o.currency)}{o.tier_hours ? ` · ${withinHoursLabel(o.tier_hours)}` : ""}</Txt>
            <Txt muted size={11} style={{ writingDirection: "ltr" }}>#{o.id.slice(0, 8)}</Txt>
          </Row>
        </Card>
      ))}
      {!loading ? <LoadError error={moreError} onRetry={() => load(true)} /> : null}
      {more && !loading && !moreError ? <Button title={t("loadMore")} variant="ghost" onPress={() => load(true)} /> : null}
    </Screen>
  );
}
