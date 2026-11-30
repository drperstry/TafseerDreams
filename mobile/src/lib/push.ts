import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { routeFromNotificationData } from "./notification-route";
import { Platform } from "react-native";
import { EAS_PROJECT_ID } from "./config";
import { supabase } from "./supabase";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerForPush(userId: string): Promise<void> {
  if (Platform.OS === "web" || !Device.isDevice) return; // web push not used (no VAPID setup)
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return;
  const { data: token } = await Notifications.getExpoPushTokenAsync(EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined);
  await supabase.from("push_tokens").upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
}

export { routeFromNotificationData } from "./notification-route";

export function useNotificationRouting() {
  const last = Notifications.useLastNotificationResponse();
  if (last && (last as any).__handled !== true) {
    (last as any).__handled = true;
    setTimeout(() => routeFromNotificationData(last.notification.request.content.data as any), 0);
  }
}

/** Run `cb` when a push arrives while the app is open (used to refresh badges). */
export function onPushReceived(cb: () => void): () => void {
  const sub = Notifications.addNotificationReceivedListener(() => cb());
  return () => sub.remove();
}
