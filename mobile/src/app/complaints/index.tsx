import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Badge, Button, Card, Chip, Empty, LoadError, Row, Screen, Stat, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { categoryLabel, COMPLAINT_STATUSES, statusLabel, statusTone } from "@/lib/complaints";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { timeAgo } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Users see their own complaints; admins see everyone's, filtered by status (RLS decides). */
export default function Complaints() {
  const { profile } = useAuth();
  const { features } = useFeatures();
  const isAdmin = profile?.role === "admin";
  const [status, setStatus] = useState<string | null>(isAdmin ? "open" : null);
  const [rows, setRows] = useState<any[] | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [stats, setStats] = useState<any>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    let q = supabase.from("complaints").select("id, number, subject, category, status, channel, whatsapp_phone, updated_at, escalated_at")
      .order("updated_at", { ascending: false }).limit(100);
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (request !== latest.current) return; // another status was chosen meanwhile
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setRows(data);
    if (isAdmin) {
      const { data: s, error: statsError } = await supabase.rpc("complaint_stats");
      if (statsError) return setLoadError(dbErrorKey(statsError.message));
      setStats(s);
    }
  }, [status, isAdmin]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function pick(next: string | null) {
    if (next === status) return;
    setRows(null); // the old rows belong to the other status
    setLoadError(null);
    setStatus(next);
  }

  return (
    <Screen onRefresh={load}>
      {!isAdmin && features.complaints ? <Button title={t("fileComplaint")} icon="mail-unread-outline" onPress={() => router.push("/complaints/new")} /> : null}
      {!isAdmin ? <Txt muted size={13}>{t("complaintsWhatsappHint")}</Txt> : null}
      {isAdmin && stats ? (
        <Row style={{ flexWrap: "wrap" }}>
          <Stat label={t("cs_open")} value={stats.open ?? 0} />
          <Stat label={t("complaintsOverdue")} value={stats.escalated ?? 0} />
          <Stat label={t("complaintsNew30d")} value={stats.new_30d ?? 0} />
          <Stat label={t("complaintsResolved30d")} value={stats.resolved_30d ?? 0} />
          <Stat label={t("complaintsAvgReply")} value={stats.avg_first_reply_hours == null ? "—" : t("hoursShort", { n: stats.avg_first_reply_hours })} />
        </Row>
      ) : null}
      {isAdmin ? (
        <Row style={{ flexWrap: "wrap" }}>
          {COMPLAINT_STATUSES.map((s) => <Chip key={s} text={statusLabel(s)} selected={status === s} onPress={() => pick(s)} />)}
          <Chip text={t("all")} selected={status === null} onPress={() => pick(null)} />
        </Row>
      ) : null}
      <LoadError error={loadError} onRetry={load} />
      {!rows ? (loadError ? null : <Txt muted>…</Txt>) : rows.length === 0 ? (loadError ? null : <Empty />) : rows.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/complaints/${c.id}`)}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>#{c.number} · {categoryLabel(c.category)}</Txt>
            <Row>
              {isAdmin && c.escalated_at && (c.status === "open" || c.status === "in_review")
                ? <Badge text={t("complaintOverdue")} tone="danger" /> : null}
              <Badge text={statusLabel(c.status)} tone={statusTone(c.status)} />
            </Row>
          </Row>
          <Txt numberOfLines={2}>{c.subject}</Txt>
          <Txt muted size={12}>{c.channel === "whatsapp" ? "WhatsApp · " : ""}{timeAgo(c.updated_at)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
