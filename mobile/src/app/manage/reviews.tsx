import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Empty, Input, Row, Screen, Stars, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

type Review = { order_id: string; rating: number; comment: string | null; mofaser_reply: string | null; created_at: string };

export default function MyReviews() {
  const { profile } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("reviews")
      .select("order_id, rating, comment, mofaser_reply, created_at")
      .eq("mofaser_id", profile!.id).order("created_at", { ascending: false }).limit(50);
    setReviews(data ?? []);
    setLoading(false);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function save(r: Review) {
    const reply = (drafts[r.order_id] ?? r.mofaser_reply ?? "").trim();
    setBusy(true);
    const { error } = await supabase.from("reviews").update({ mofaser_reply: reply || null }).eq("order_id", r.order_id);
    setBusy(false);
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    setReviews((list) => list.map((x) => (x.order_id === r.order_id ? { ...x, mofaser_reply: reply || null } : x)));
    setEditing(null);
  }

  return (
    <Screen onRefresh={load} refreshing={loading}>
      {reviews.length === 0 ? <Empty text={t("noReviews")} /> : reviews.map((r) => (
        <Card key={r.order_id}>
          <Row style={{ justifyContent: "space-between" }}><Stars value={r.rating} /><Txt muted size={12}>{timeAgo(r.created_at)}</Txt></Row>
          {r.comment ? <Txt>{r.comment}</Txt> : null}
          {editing === r.order_id ? (
            <>
              <Input
                label={t("yourReply")}
                value={drafts[r.order_id] ?? r.mofaser_reply ?? ""}
                onChangeText={(v) => setDrafts((d) => ({ ...d, [r.order_id]: v }))}
                multiline maxLength={1000} style={{ minHeight: 70 }}
              />
              <Row>
                <Button title={t("save")} onPress={() => save(r)} loading={busy} />
                <Button title={t("cancel")} variant="ghost" onPress={() => setEditing(null)} />
              </Row>
            </>
          ) : (
            <>
              {r.mofaser_reply ? <Txt muted size={13}>↩︎ {r.mofaser_reply}</Txt> : null}
              <Button title={r.mofaser_reply ? t("editReply") : t("reply")} icon="arrow-undo-outline" variant="secondary" onPress={() => setEditing(r.order_id)} />
            </>
          )}
        </Card>
      ))}
    </Screen>
  );
}
