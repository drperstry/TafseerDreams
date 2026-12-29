import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Empty, LoadError, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { timeAgo } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function Applications() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("mofaser_applications").select("*, profiles!mofaser_applications_user_id_fkey(display_name)")
      .eq("status", "pending").order("created_at");
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setRows(data);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function review(id: string, approve: boolean) {
    const { error } = await supabase.rpc("review_application", { app_id: id, approve, note: null });
    if (error) Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }

  return (
    <Screen onRefresh={load}>
      <LoadError error={loadError} onRetry={load} />
      {!rows ? (loadError ? null : <Txt muted>…</Txt>) : rows.length === 0 ? (loadError ? null : <Empty />) : rows.map((a) => (
        <Card key={a.id}>
          <Txt bold>{a.profiles?.display_name}</Txt>
          <Txt muted size={12}>{timeAgo(a.created_at)}</Txt>
          <Txt>{a.bio}</Txt>
          {a.experience ? <Txt muted>{a.experience}</Txt> : null}
          <Row>
            <Button title={t("approve")} onPress={() => review(a.id, true)} style={{ flex: 1 }} />
            <Button title={t("reject")} variant="danger" onPress={() => review(a.id, false)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
