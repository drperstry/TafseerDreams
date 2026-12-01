import { router } from "expo-router";
import { notificationPath } from "./notification-path";

/** Route a tapped notification to the right screen (navigate: no duplicate if it is already open). */
export function routeFromNotificationData(data: Record<string, any> | undefined) {
  if (!data) return;
  router.navigate(notificationPath(data) as any);
}
