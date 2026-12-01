import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { routeFromNotificationData } from "./notification-route";
import { useEffect } from "react";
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
  // SQL hands the token over if it still belongs to whoever used this device before.
  const { error } = await supabase.rpc("claim_push_token", { tok: token, plat: Platform.OS });
  if (!error) deviceToken = token;
}

let deviceToken: string | null = null;

/** Before sign-out: stop pushes for this account on this device. */
export async function unregisterPush(): Promise<void> {
  if (!deviceToken) return;
  await supabase.from("push_tokens").delete().eq("token", deviceToken).then(() => {}, () => {});
  deviceToken = null;
}

export { routeFromNotificationData } from "./notification-route";

/** Open the screen for a tapped push. Waits until the navigator is mounted (`ready`),
 *  so a tap that cold-starts the app isn't lost while the session loads. */
export function useNotificationRouting(ready: boolean) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !last || (last as any).__handled === true) return;
    const id = setTimeout(() => {
      (last as any).__handled = true;
      routeFromNotificationData(last.notification.request.content.data as any);
    }, 0);
    return () => clearTimeout(id);
  }, [ready, last]);
}

/** Run `cb` when a push arrives while the app is open (used to refresh badges). */
export function onPushReceived(cb: () => void): () => void {
  const sub = Notifications.addNotificationReceivedListener(() => cb());
  return () => sub.remove();
}
