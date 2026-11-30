import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Badge, Button, Card, Chip, Empty, Row, Screen, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { categoryLabel, COMPLAINT_STATUSES, statusLabel, statusTone } from "@/lib/complaints";
import { useFeatures } from "@/lib/features";
import { timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Users see their own complaints; admins see everyone's, filtered by status (RLS decides). */
export default function Complaints() {
  const { profile } = useAuth();
  const { features } = useFeatures();
  const isAdmin = profile?.role === "admin";
  const [status, setStatus] = useState<string | null>(isAdmin ? "open" : null);
  const [rows, setRows] = useState<any[]>([]);

  const load = useCallback(async () => {
    let q = supabase.from("complaints").select("id, number, subject, category, status, channel, whatsapp_phone, updated_at")
      .order("updated_at", { ascending: false }).limit(100);
    if (status) q = q.eq("status", status);
    const { data } = await q;
    setRows(data ?? []);
  }, [status]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <Screen onRefresh={load}>
      {!isAdmin && features.complaints ? <Button title={`📮 ${t("fileComplaint")}`} onPress={() => router.push("/complaints/new")} /> : null}
      {!isAdmin ? <Txt muted size={13}>{t("complaintsWhatsappHint")}</Txt> : null}
      {isAdmin ? (
        <Row style={{ flexWrap: "wrap" }}>
          {COMPLAINT_STATUSES.map((s) => <Chip key={s} text={statusLabel(s)} selected={status === s} onPress={() => setStatus(s)} />)}
          <Chip text={t("all")} selected={status === null} onPress={() => setStatus(null)} />
        </Row>
      ) : null}
      {rows.length === 0 ? <Empty /> : rows.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/complaints/${c.id}`)}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold>#{c.number} · {categoryLabel(c.category)}</Txt>
            <Badge text={statusLabel(c.status)} tone={statusTone(c.status)} />
          </Row>
          <Txt numberOfLines={2}>{c.subject}</Txt>
          <Txt muted size={12}>{c.channel === "whatsapp" ? "🟢 WhatsApp · " : ""}{timeAgo(c.updated_at)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
