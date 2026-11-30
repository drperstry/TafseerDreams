import * as Notifications from "expo-notifications";
import { usePathname } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { supabase } from "./supabase";

export type UnreadCounts = { chats: number; notifications: number };

/** Badge counts from one SQL call. Refreshed on navigation, app foreground and incoming push — never polled. */
export function useUnreadCounts(enabled: boolean): UnreadCounts {
  const [counts, setCounts] = useState<UnreadCounts>({ chats: 0, notifications: 0 });
  const pathname = usePathname();
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const { data } = await supabase.rpc("my_unread_counts");
    if (data) setCounts({ chats: Number(data.chats) || 0, notifications: Number(data.notifications) || 0 });
  }, [enabled]);

  useEffect(() => { refresh(); }, [refresh, pathname]);
  useEffect(() => {
    const app = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    const push = Notifications.addNotificationReceivedListener(() => { refresh(); });
    return () => { app.remove(); push.remove(); };
  }, [refresh]);
  return counts;
}

/** Text for a badge: hidden at 0, capped at 99+. */
export function badgeText(n: number): string | undefined {
  return n <= 0 ? undefined : n > 99 ? "99+" : String(n);
}
