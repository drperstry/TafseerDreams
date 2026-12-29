import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { Avatar, Badge, Button, Card, Chip, Empty, Hero, Input, LoadError, Row, Stars, Stat, Txt, Verified, Icon } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { dateTime, money, responseLabel } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";
import type { Profile, Service } from "@/lib/types";

type MofaserRow = Profile & { services: Pick<Service, "price_cents" | "kind">[] };
type Sort = "rating" | "price" | "orders";

function Discover() {
  const c = useTheme();
  const { profile } = useAuth();
  const { features } = useFeatures();
  const [rows, setRows] = useState<MofaserRow[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("rating");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [suggested, setSuggested] = useState<{ id: string; response_minutes: number | null }[]>([]);

  const load = useCallback(async () => {
    setRefreshing(true);
    // Offline: keep what is on screen (no crash); pull to refresh retries.
    try {
      supabase.rpc("suggest_mofasers", { lim: 3 }).then(({ data: s }) => { if (s) setSuggested(s as any); }, () => {});
      const { data, error } = await supabase.from("profiles")
        .select("id, display_name, avatar_url, bio, years_experience, fulfilled_count, is_available, is_verified, rating_avg, rating_count, followers_count, completed_orders, services(price_cents, kind)")
        .eq("role", "mofaser").eq("is_suspended", false).eq("services.active", true)
        .order("rating_avg", { ascending: false }).limit(100);
      if (data) setRows(data as any);
      setLoadError(error ? dbErrorKey(error.message) : null);
    } catch {
      setLoadError("networkError");
    } finally {
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const minPrice = (r: MofaserRow) => Math.min(...(r.services.length ? r.services.map((s) => s.price_cents) : [Infinity]));
    return rows
      .filter((r) => !onlyAvailable || r.is_available)
      .filter((r) => !needle || r.display_name.toLowerCase().includes(needle) || (r.bio ?? "").toLowerCase().includes(needle))
      .sort((a, b) => sort === "price" ? minPrice(a) - minPrice(b) : sort === "orders" ? b.completed_orders - a.completed_orders
        : (b.is_available ? 1 : 0) - (a.is_available ? 1 : 0) || b.rating_avg - a.rating_avg);
  }, [rows, q, sort, onlyAvailable]);
  const picks = useMemo(() => suggested
    .map((sg) => ({ ...sg, row: rows.find((r) => r.id === sg.id) }))
    .filter((p): p is { id: string; response_minutes: number | null; row: MofaserRow } => !!p.row), [suggested, rows]);

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={list}
      keyExtractor={(r) => r.id}
      refreshing={refreshing}
      onRefresh={load}
      ListHeaderComponent={
        <View style={{ gap: space(3) }}>
          <Hero title={t("helloName", { name: profile?.display_name?.split(" ")[0] ?? "" })} subtitle={t("heroSubtitle")} icon="book">
            <Input placeholder={t("search")} value={q} onChangeText={setQ} />
          </Hero>
          {features.fulfilled_stories ? (
            <Card onPress={() => router.push("/stories")} style={{ backgroundColor: c.successSoft, paddingVertical: space(3) }}>
              <Row>
                <Icon name="ribbon" size={22} color={c.success} />
                <View style={{ flex: 1 }}>
                  <Txt bold style={{ color: c.success }}>{t("storiesTitle")}</Txt>
                  <Txt size={13} muted>{t("storiesBanner")}</Txt>
                </View>
              </Row>
            </Card>
          ) : null}
          {features.symbols || features.public_feed ? (
            <Row style={{ alignItems: "stretch" }}>
              {features.symbols ? (
                <Card onPress={() => router.push("/symbols")} style={{ flex: 1, paddingVertical: space(3) }} accessibilityLabel={t("symbolsTitle")}>
                  <Ionicons name="book-outline" size={22} color={c.primary} />
                  <Txt bold style={{ color: c.primary }}>{t("symbolsTitle")}</Txt>
                  <Txt size={12} muted>{t("symbolsBanner")}</Txt>
                </Card>
              ) : null}
              {features.public_feed ? (
                <Card onPress={() => router.push("/feed")} style={{ flex: 1, paddingVertical: space(3) }} accessibilityLabel={t("feedTitle")}>
                  <Ionicons name="reader-outline" size={22} color={c.accent} />
                  <Txt bold style={{ color: c.accent }}>{t("feedTitle")}</Txt>
                  <Txt size={12} muted>{t("feedBanner")}</Txt>
                </Card>
              ) : null}
            </Row>
          ) : null}
          {picks.length && !q.trim() ? (
            <Card style={{ gap: space(2) }}>
              <Row>
                <Ionicons name="people" size={18} color={c.primary} />
                <View style={{ flex: 1 }}>
                  <Txt bold>{t("suggestedTitle")}</Txt>
                  <Txt size={12} muted>{t("suggestedHint")}</Txt>
                </View>
              </Row>
              {picks.map((p) => (
                <Pressable key={p.id} onPress={() => router.push(`/mofaser/${p.id}`)} accessibilityRole="button" accessibilityLabel={p.row.display_name}>
                  <Row gap={3}>
                    <Avatar uri={p.row.avatar_url} name={p.row.display_name} size={40} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Row>
                        <Txt bold>{p.row.display_name}</Txt>
                        {p.row.is_verified ? <Verified size={14} /> : null}
                      </Row>
                      <Stars value={Number(p.row.rating_avg)} count={p.row.rating_count} />
                    </View>
                    {p.response_minutes != null ? <Badge text={t("repliesWithin", { t: responseLabel(p.response_minutes) })} tone="success" /> : null}
                  </Row>
                </Pressable>
              ))}
            </Card>
          ) : null}
          <Row style={{ flexWrap: "wrap" }}>
            <Chip icon="star" text={t("topRated")} selected={sort === "rating"} onPress={() => setSort("rating")} />
            <Chip text={t("price")} selected={sort === "price"} onPress={() => setSort("price")} />
            <Chip text={t("completed")} selected={sort === "orders"} onPress={() => setSort("orders")} />
            <Chip text={t("availableNow")} selected={onlyAvailable} onPress={() => setOnlyAvailable((v) => !v)} />
          </Row>
          <LoadError error={loadError} onRetry={load} />
        </View>
      }
      ListEmptyComponent={loadError ? undefined : <Empty />}
      renderItem={({ item }) => {
        const prices = item.services.map((s) => s.price_cents);
        return (
          <Card onPress={() => router.push(`/mofaser/${item.id}`)}>
            <Row gap={3}>
              <Avatar uri={item.avatar_url} name={item.display_name} size={56} />
              <View style={{ flex: 1, gap: 4 }}>
                <Row>
                  <Txt bold size={17}>{item.display_name}</Txt>
                  {item.is_verified ? <Verified size={16} /> : null}
                </Row>
                <Stars value={Number(item.rating_avg)} count={item.rating_count} />
                <Txt muted size={13} numberOfLines={1}>{[item.years_experience ? t("yearsExperienceShort", { n: item.years_experience }) : null, item.fulfilled_count ? t("fulfilledShort", { n: item.fulfilled_count }) : null].filter(Boolean).join(" · ") || item.bio || ""}</Txt>
              </View>
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <Badge text={item.is_available ? t("availableNow") : t("unavailable")} tone={item.is_available ? "success" : "muted"} />
                {prices.length ? <Txt bold style={{ color: c.primary }}>{money(Math.min(...prices))}+</Txt> : null}
              </View>
            </Row>
          </Card>
        );
      }}
    />
  );
}

function MofaserHome() {
  const { profile, refreshProfile } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    const { data, error } = await supabase.from("orders").select("id, status, dream_text, due_at, price_cents, currency, conversation_id, service_kind")
      .eq("mofaser_id", profile!.id).in("status", ["paid", "in_progress"]).order("due_at", { ascending: true });
    setRefreshing(false);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setOrders(data);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function toggleAvailable() {
    const { error } = await supabase.from("profiles").update({ is_available: !profile!.is_available }).eq("id", profile!.id);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    refreshProfile();
  }

  return (
    <FlatList
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={orders}
      keyExtractor={(o) => o.id}
      refreshing={refreshing}
      onRefresh={load}
      ListHeaderComponent={
        <View style={{ gap: space(3) }}>
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt bold>{t("available")}</Txt>
              <Pressable onPress={toggleAvailable} accessibilityRole="switch" accessibilityState={{ checked: !!profile?.is_available }} accessibilityLabel={t("a11yToggleAvailable")}><Badge text={profile?.is_available ? t("availableNow") : t("unavailable")} tone={profile?.is_available ? "success" : "danger"} /></Pressable>
            </Row>
          </Card>
          <Row>
            <Stat label={t("followers")} value={profile?.followers_count ?? 0} />
            <Stat label={t("completed")} value={profile?.completed_orders ?? 0} />
          </Row>
          <Txt bold size={18}>{t("incoming")}{loadError && !orders.length ? "" : ` (${orders.length})`}</Txt>
          <LoadError error={loadError} onRetry={load} />
        </View>
      }
      ListEmptyComponent={loadError ? undefined : <Empty />}
      renderItem={({ item }) => {
        const late = item.due_at && new Date(item.due_at) < new Date();
        return (
          <Card onPress={() => item.conversation_id && router.push(`/chat/${item.conversation_id}`)}>
            <Row style={{ justifyContent: "space-between" }}>
              <Badge text={t(`status_${item.status}` as any)} tone="accent" />
              {late ? <Badge text={t("late")} tone="danger" /> : <Txt muted size={12}>{t("due")}: {dateTime(item.due_at)}</Txt>}
            </Row>
            <Txt numberOfLines={3}>{item.dream_text}</Txt>
            <Txt bold>{money(item.price_cents, item.currency)}</Txt>
          </Card>
        );
      }}
    />
  );
}

function AdminHome() {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const load = useCallback(async () => {
    setRefreshing(true);
    const { data, error } = await supabase.rpc("admin_stats");
    setRefreshing(false);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setStats(data);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const s = stats ?? {};
  const count = (n: number | undefined) => (stats ? ` (${n ?? 0})` : ""); // no "(0)" before the numbers are known
  return (
    <FlatList
      data={[]}
      renderItem={() => null}
      refreshing={refreshing}
      onRefresh={load}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      ListHeaderComponent={
        <View style={{ gap: space(3) }}>
          <LoadError error={loadError} onRetry={load} />
          <Row style={{ flexWrap: "wrap" }}>
            <Stat label={t("users")} value={s.users ?? "–"} />
            <Stat label={t("mofasers")} value={s.mofasers ?? "–"} />
            <Stat label={t("gmv")} value={stats ? money(s.gmv_30d_cents ?? 0) : "–"} />
            <Stat label={t("revenue")} value={stats ? money(s.commission_30d_cents ?? 0) : "–"} />
            <Stat label={t("orders")} value={s.orders_30d ?? "–"} />
            <Stat label={t("lateOrders")} value={s.late_orders ?? "–"} />
          </Row>
          <Button title={`${t("pendingApps")}${count(s.pending_applications)}`} variant="secondary" onPress={() => router.push("/admin/applications")} />
          <Button title={`${t("openSupport")}${count(s.open_support)}`} variant="secondary" onPress={() => router.push("/inbox")} />
          <Button title={`${t("reports")}${count(s.open_reports)}`} variant="secondary" onPress={() => router.push("/admin/users?tab=reports")} />
        </View>
      }
    />
  );
}

export default function Home() {
  const { profile } = useAuth();
  if (profile?.role === "admin") return <AdminHome />;
  if (profile?.role === "mofaser") return <MofaserHome />;
  return <Discover />;
}
