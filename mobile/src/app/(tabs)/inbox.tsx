import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, View } from "react-native";
import { Avatar, Badge, Card, Empty, Icon, LoadError, Row, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { timeAgo } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";
import type { ConversationRow } from "@/lib/types";

const kindIcon = { consultation: "chatbubble-ellipses-outline", support: "help-buoy-outline", admin_mofaser: "shield-checkmark-outline" } as const;

export default function Inbox() {
  const c = useTheme();
  const [rows, setRows] = useState<ConversationRow[]>([]);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    const { data, error } = await supabase.rpc("my_conversations");
    setRefreshing(false);
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setRows((data as ConversationRow[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <FlatList
      contentContainerStyle={{ padding: space(4), gap: space(2) }}
      data={rows}
      keyExtractor={(r) => r.id}
      refreshing={refreshing}
      onRefresh={load}
      ListHeaderComponent={<LoadError error={loadError} onRetry={load} />}
      ListEmptyComponent={loadError ? undefined : <Empty />}
      renderItem={({ item }) => (
        <Card onPress={() => router.push(`/chat/${item.id}`)} style={{ opacity: item.is_open ? 1 : 0.65 }}>
          <Row gap={3}>
            <Avatar uri={item.other_avatar} name={item.other_name ?? (item.kind === "support" ? t("support") : t("dreamer"))} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Row gap={1.5} style={{ flexShrink: 1 }}><Icon name={kindIcon[item.kind]} size={16} color={c.primary} /><Txt bold numberOfLines={1} style={{ flexShrink: 1 }}>{item.kind === "support" ? `${t("support")}: ${item.subject ?? ""}` : item.other_name ?? item.subject}</Txt></Row>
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
