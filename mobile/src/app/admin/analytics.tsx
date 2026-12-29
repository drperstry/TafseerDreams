import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Badge, Card, Chip, LoadError, Row, Screen, Stat, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { money, responseLabel } from "@/lib/format";
import { getLocale, t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

type Day = { date: string; orders: number; revenue_cents: number };
type Analytics = {
  days: number; currency: string; orders: number; paid_orders: number; orders_by_status: Record<string, number>;
  gmv_cents: number; revenue_cents: number; commission_cents: number; refunds_count: number; refunds_cents: number;
  new_users: number; new_mofasers: number; active_mofasers: number; avg_first_response_minutes: number | null;
  complaints_open: number; complaints_overdue: number; series: Day[];
};

const PERIODS = [7, 30, 90] as const;
const CHART_HEIGHT = 140;

/** "2026-12-01" → "1/12" (Makkah calendar day from the server; no timezone shift). */
function dayLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return getLocale() === "ar" ? `${d}/${m}` : `${m}/${d}`;
}

/** Read-only admin dashboard: one admin_analytics() call per load / pull to refresh. */
export default function AdminAnalytics() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const latest = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [metric, setMetric] = useState<"orders" | "revenue">("orders");

  const load = useCallback(async () => {
    const request = ++latest.current;
    const { data: res, error } = await supabase.rpc("admin_analytics", { days });
    if (request !== latest.current) return; // another period was chosen meanwhile
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setData(res as Analytics);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function pick(next: (typeof PERIODS)[number]) {
    if (next === days) return;
    setData(null); // the old numbers belong to the other period
    setLoadError(null);
    setDays(next);
  }

  const cur = data?.currency ?? "SAR";
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Row style={{ flexWrap: "wrap" }}>
        {PERIODS.map((p) => <Chip key={p} text={t("lastNDays", { n: p })} selected={days === p} onPress={() => pick(p)} />)}
      </Row>
      <LoadError error={loadError} onRetry={load} />
      {!data ? (loadError ? null : <Txt muted>…</Txt>) : (
        <>
          <Row style={{ flexWrap: "wrap" }}>
            <Stat label={t("paidOrders")} value={data.paid_orders} />
            <Stat label={t("grossSales")} value={money(data.gmv_cents, cur)} />
            <Stat label={t("netRevenue")} value={money(data.revenue_cents, cur)} />
            <Stat label={t("commissionTotal")} value={money(data.commission_cents, cur)} />
            <Stat label={t("refundsLabel")} value={`${data.refunds_count} · ${money(data.refunds_cents, cur)}`} />
            <Stat label={t("avgFirstResponse")} value={data.avg_first_response_minutes == null ? "—" : responseLabel(Number(data.avg_first_response_minutes))} />
            <Stat label={t("newUsers")} value={data.new_users} />
            <Stat label={t("newMofasers")} value={data.new_mofasers} />
            <Stat label={t("activeMofasers")} value={data.active_mofasers} />
            <Stat label={t("complaintsOpen")} value={data.complaints_open} />
            <Stat label={t("complaintsLate")} value={data.complaints_overdue} />
          </Row>

          <Card>
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <Txt bold accessibilityRole="header">{metric === "orders" ? t("dailyPaidOrders") : t("dailyRevenue")}</Txt>
              <Row>
                <Chip text={t("ordersCount")} selected={metric === "orders"} onPress={() => setMetric("orders")} />
                <Chip text={t("grossSales")} selected={metric === "revenue"} onPress={() => setMetric("revenue")} />
              </Row>
            </Row>
            <BarChart series={data.series} value={(d) => (metric === "orders" ? d.orders : d.revenue_cents)}
              format={(v) => (metric === "orders" ? String(v) : money(v, cur))} />
          </Card>

          <Card>
            <Txt bold accessibilityRole="header">{t("ordersByStatus")} · {data.orders}</Txt>
            <Row style={{ flexWrap: "wrap" }}>
              {Object.entries(data.orders_by_status).sort((a, b) => b[1] - a[1]).map(([s, n]) => (
                <Badge key={s} text={`${t(`status_${s}` as any)}: ${n}`} tone={s === "refunded" || s === "refund_pending" ? "danger" : s === "completed" ? "success" : "muted"} />
              ))}
            </Row>
          </Card>
        </>
      )}
    </Screen>
  );
}

/**
 * Single-series bar chart from plain Views (no chart library): one theme hue,
 * thin bars with rounded tops on a baseline, 2px gaps, the peak value and the
 * first/last day labelled. Tapping a bar shows its day and value (the touch
 * equivalent of a hover tooltip); each bar has a screen-reader label.
 */
function BarChart({ series, value, format }: { series: Day[]; value: (d: Day) => number; format: (v: number) => string }) {
  const c = useTheme();
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [series]);
  if (!series.length) return null;
  const max = Math.max(...series.map(value), 0);
  const gap = series.length > 45 ? 1 : 2;
  const sel = picked == null ? null : series[picked];
  return (
    <View style={{ gap: space(1.5) }}>
      <Txt muted size={12}>
        {sel ? t("chartDay", { date: dayLabel(sel.date), v: format(value(sel)) }) : t("chartPeak", { v: format(max) })}
      </Txt>
      <View style={{ height: CHART_HEIGHT, flexDirection: "row", alignItems: "flex-end", gap,
        borderBottomWidth: 1, borderBottomColor: c.border }}>
        {series.map((d, i) => {
          const v = value(d);
          const h = max > 0 ? Math.max((v / max) * CHART_HEIGHT, v > 0 ? 3 : 0) : 0;
          return (
            <Pressable key={d.date} onPress={() => setPicked(picked === i ? null : i)} style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}
              accessibilityRole="button" accessibilityLabel={t("chartDay", { date: dayLabel(d.date), v: format(v) })}>
              <View style={{ height: h, borderTopLeftRadius: 4, borderTopRightRadius: 4,
                backgroundColor: c.primary, opacity: picked == null || picked === i ? 1 : 0.45 }} />
            </Pressable>
          );
        })}
      </View>
      <Row style={{ justifyContent: "space-between" }}>
        <Txt muted size={11}>{dayLabel(series[0].date)}</Txt>
        <Txt muted size={11}>{dayLabel(series[series.length - 1].date)}</Txt>
      </Row>
    </View>
  );
}
