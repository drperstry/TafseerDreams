import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Empty, Row, Screen, Txt } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function Applications() {
  const [rows, setRows] = useState<any[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from("mofaser_applications").select("*, profiles!mofaser_applications_user_id_fkey(display_name)")
      .eq("status", "pending").order("created_at");
    setRows(data ?? []);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function review(id: string, approve: boolean) {
    const { error } = await supabase.rpc("review_application", { app_id: id, approve, note: null });
    if (error) Alert.alert(t("error"), error.message);
    load();
  }

  return (
    <Screen onRefresh={load}>
      {rows.length === 0 ? <Empty /> : rows.map((a) => (
        <Card key={a.id}>
          <Txt bold>{a.profiles?.display_name}</Txt>
          <Txt muted size={12}>{timeAgo(a.created_at)}</Txt>
          <Txt>{a.bio}</Txt>
          {a.experience ? <Txt muted>{a.experience}</Txt> : null}
          <Txt muted size={13}>{(a.specialties ?? []).join(" · ")}</Txt>
          <Row>
            <Button title={t("approve")} onPress={() => review(a.id, true)} style={{ flex: 1 }} />
            <Button title={t("reject")} variant="danger" onPress={() => review(a.id, false)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
