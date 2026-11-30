import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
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
  if (!Device.isDevice) return;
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

/** Route a tapped notification to the right screen. */
export function routeFromNotificationData(data: Record<string, any> | undefined) {
  if (!data) return;
  switch (data.type) {
    case "message":
      return router.push(`/chat/${data.conversation_id}`);
    case "call":
      return router.push(`/call/${data.conversation_id}`);
    case "order":
      return data.conversation_id ? router.push(`/chat/${data.conversation_id}`) : router.push("/orders");
    case "offer":
      return router.push(`/mofaser/${data.mofaser_id}?offer=${data.offer_id}`);
    default:
      return router.push("/notifications");
  }
}

export function useNotificationRouting() {
  const last = Notifications.useLastNotificationResponse();
  if (last && (last as any).__handled !== true) {
    (last as any).__handled = true;
    setTimeout(() => routeFromNotificationData(last.notification.request.content.data as any), 0);
  }
}
