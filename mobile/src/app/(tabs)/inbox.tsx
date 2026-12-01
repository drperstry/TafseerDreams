import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, View } from "react-native";
import { Avatar, Badge, Card, Empty, Row, Txt } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space } from "@/lib/theme";
import type { ConversationRow } from "@/lib/types";

const kindIcon = { consultation: "🌙", support: "🛟", admin_mofaser: "🛡" } as const;

export default function Inbox() {
  const [rows, setRows] = useState<ConversationRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    const { data } = await supabase.rpc("my_conversations");
    setRows((data as ConversationRow[]) ?? []);
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <FlatList
      contentContainerStyle={{ padding: space(4), gap: space(2) }}
      data={rows}
      keyExtractor={(r) => r.id}
      refreshing={refreshing}
      onRefresh={load}
      ListEmptyComponent={<Empty />}
      renderItem={({ item }) => (
        <Card onPress={() => router.push(`/chat/${item.id}`)} style={{ opacity: item.is_open ? 1 : 0.65 }}>
          <Row gap={3}>
            <Avatar uri={item.other_avatar} name={item.other_name ?? kindIcon[item.kind]} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt bold numberOfLines={1}>{kindIcon[item.kind]} {item.kind === "support" ? `${t("support")}: ${item.subject ?? ""}` : item.other_name ?? item.subject}</Txt>
                <Txt muted size={12}>{timeAgo(item.last_message_at)}</Txt>
              </Row>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt muted numberOfLines={1} style={{ flex: 1 }}>{item.blocked ? t("youBlockedUser") : item.last_message_preview ?? ""}</Txt>
                {item.unread > 0 ? <Badge text={String(item.unread)} tone="accent" /> : null}
              </Row>
            </View>
          </Row>
        </Card>
      )}
    />
  );
}
