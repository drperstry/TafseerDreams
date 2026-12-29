import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { Button, Card, Chip, Empty, LoadError, Row, Screen, Txt } from "@/components/ui";
import { AUDIT_LABEL } from "@/lib/admin";
import { dbErrorKey } from "@/lib/db-errors";
import { dateTime } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space } from "@/lib/theme";

type Entry = {
  id: number; action: string; target_type: string; target_id: string | null; details: Record<string, unknown>; created_at: string;
  admin: { display_name: string } | null;
};
const FILTERS = [["auditAll", null], ["auditOrders", "order"], ["auditUsers", "profile"], ["auditSettings", "app_settings"]] as const;
const PAGE = 50;

const yesNo = (v: unknown) => (v === true ? t("auditOn") : v === false ? t("auditOff") : String(v));

/** Readable label + value for one changed field (features, statuses, flags). */
function field(k: string, v: unknown): string {
  const fmt = (x: unknown) => (typeof x === "boolean" ? yesNo(x) : k === "from_status" ? t(`status_${x}` as any) : String(x ?? "—"));
  const val = v && typeof v === "object" && "to" in (v as any) ? `${fmt((v as any).from)} → ${fmt((v as any).to)}` : fmt(v);
  const label =
    k.startsWith("feature_") ? t(`feat_${k.slice(8)}` as any)
    : k === "from_status" ? t("auditFromStatus")
    : k === "hours" ? t("auditHours")
    : k === "is_verified" ? t("verifiedBadge")
    : k === "is_suspended" ? t("suspend")
    : k === "commission_override" ? t("commissionOverride")
    : k === "role" ? t("auditRole")
    : k === "reason" ? t("auditReason")
    : k;
  return `${label}: ${val}`;
}

/** One readable line for the change details. */
function summary(d: Record<string, unknown>): string {
  return Object.entries(d ?? {}).slice(0, 6).map(([k, v]) => field(k, v)).join(" · ");
}

// Admin › Audit log: who changed what, when (public.admin_audit_log, admins only).
export default function AdminAudit() {
  const [f, setF] = useState(0);
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [moreError, setMoreError] = useState<TKey | null>(null);
  const [more, setMore] = useState(false);
  const reqId = useRef(0);

  const count = rows?.length ?? 0;

  const load = useCallback(async (append = false) => {
    const id = ++reqId.current;
    const from = append ? count : 0;
    let q = supabase.from("admin_audit_log")
      .select("id, action, target_type, target_id, details, created_at, admin:profiles!admin_audit_log_admin_id_fkey(display_name)")
      .order("created_at", { ascending: false }).range(from, from + PAGE - 1);
    const type = FILTERS[f][1];
    if (type) q = q.eq("target_type", type);
    const { data, error } = await q;
    if (id !== reqId.current) return; // a newer filter/page replaced this request
    if (error) return (append ? setMoreError : setLoadError)(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setMoreError(null);
    const list = (data as unknown as Entry[]) ?? [];
    setRows((prev) => (append ? [...(prev ?? []), ...list] : list));
    setMore(list.length === PAGE);
  }, [f, count]);
  useFocusEffect(useCallback(() => { load(false); }, [f])); // eslint-disable-line react-hooks/exhaustive-deps

  function pick(next: number) {
    if (next === f) return;
    setRows(null); // the old rows belong to the other filter
    setMore(false);
    setLoadError(null);
    setMoreError(null);
    setF(next);
  }

  return (
    <Screen onRefresh={() => load(false)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
        {FILTERS.map(([label], i) => <Chip key={label} text={t(label)} selected={f === i} onPress={() => pick(i)} />)}
      </ScrollView>
      <LoadError error={loadError} onRetry={() => load(false)} />
      {!rows ? (loadError ? null : <Txt muted>…</Txt>) : !rows.length ? (loadError ? null : <Empty text={t("auditNone")} />) : rows.map((a) => (
        <Card key={a.id} onPress={a.target_type === "order" && a.target_id ? () => router.push(`/admin/order/${a.target_id}`) : undefined}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>{t(AUDIT_LABEL[a.action] ?? "auditOther")}</Txt>
            <Txt muted size={12}>{dateTime(a.created_at)}</Txt>
          </Row>
          <Txt muted size={13}>{`${t("auditBy")}: ${a.admin?.display_name ?? t("auditSystem")}${a.target_id && a.target_type !== "app_settings" ? ` · #${a.target_id.slice(0, 8)}` : ""}`}</Txt>
          {Object.keys(a.details ?? {}).length ? <Txt size={13} selectable>{summary(a.details)}</Txt> : null}
        </Card>
      ))}
      <LoadError error={moreError} onRetry={() => load(true)} />
      {more && !moreError ? <Button title={t("loadMore")} variant="ghost" onPress={() => load(true)} /> : null}
    </Screen>
  );
}
