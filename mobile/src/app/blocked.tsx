import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Avatar, Button, Card, Empty, LoadError, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { dateTime } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

type Blocked = { user_id: string; display_name: string | null; role: string; created_at: string };

/** Users I blocked (my_blocked_users RPC), with unblock. */
export default function BlockedUsers() {
  const [rows, setRows] = useState<Blocked[] | null>(null);
  const [loadError, setLoadError] = useState<TKey | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("my_blocked_users");
    if (error) return setLoadError(dbErrorKey(error.message)); // keep what is on screen
    setLoadError(null);
    setRows((data as Blocked[]) ?? []);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function unblock(u: Blocked) {
    const { error } = await supabase.rpc("unblock_user", { target: u.user_id });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }

  return (
    <Screen onRefresh={load}>
      <Txt muted size={13}>{t("blockedUsersHint")}</Txt>
      <LoadError error={loadError} onRetry={load} />
      {rows && rows.length === 0 && !loadError ? <Empty text={t("blockedUsersEmpty")} /> : null}
      {(rows ?? []).map((u) => {
        const name = u.display_name ?? t("dreamer");
        return (
          <Card key={u.user_id}>
            <Row gap={3}>
              <Avatar name={name} size={40} />
              <Txt bold style={{ flex: 1 }} numberOfLines={1}>{name}</Txt>
              <Button title={t("unblockUser")} variant="secondary" onPress={() => unblock(u)} style={{ paddingVertical: 8 }}
                accessibilityLabel={`${t("unblockUser")}: ${name}`} />
            </Row>
            <Txt muted size={12}>{t("blockedOn", { when: dateTime(u.created_at) })}</Txt>
          </Card>
        );
      })}
    </Screen>
  );
}
