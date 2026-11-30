import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList } from "react-native";
import { Card, Empty, Row, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { routeFromNotificationData } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";

export default function Notifications() {
  const { profile } = useAuth();
  const c = useTheme();
  const [rows, setRows] = useState<any[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from("notifications").select("*").eq("user_id", profile!.id).order("created_at", { ascending: false }).limit(100);
    setRows(data ?? []);
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", profile!.id).is("read_at", null);
  }, [profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <FlatList
      contentContainerStyle={{ padding: space(4), gap: space(2) }}
      data={rows}
      keyExtractor={(r) => String(r.id)}
      ListEmptyComponent={<Empty />}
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
