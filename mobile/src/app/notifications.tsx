import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList } from "react-native";
import { Card, Empty, LoadError, Row, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { timeAgo } from "@/lib/format";
import type { TKey } from "@/lib/i18n";
import { routeFromNotificationData } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export default function Notifications() {
  const { profile } = useAuth();
  const c = useTheme();
  const [rows, setRows] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("notifications").select("*").eq("user_id", profile!.id).order("created_at", { ascending: false }).limit(100);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setRows(data);
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", profile!.id).is("read_at", null);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <FlatList
      contentContainerStyle={{ padding: space(4), gap: space(2) }}
      data={rows}
      keyExtractor={(r) => String(r.id)}
      ListHeaderComponent={<LoadError error={loadError} onRetry={load} />}
      ListEmptyComponent={loadError ? undefined : <Empty />}
      renderItem={({ item }) => (
        <Card onPress={() => routeFromNotificationData(item.data)} style={item.read_at ? undefined : { backgroundColor: c.primarySoft }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt bold style={{ flex: 1 }}>{item.title}</Txt>
            <Txt muted size={12}>{timeAgo(item.created_at)}</Txt>
          </Row>
          {item.body ? <Txt muted>{item.body}</Txt> : null}
        </Card>
      )}
    />
  );
}
