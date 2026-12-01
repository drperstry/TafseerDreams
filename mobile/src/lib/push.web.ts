// Web build: no native push (expo-notifications device APIs are native-only).
// The in-app notifications list and the header bell still work.
export { routeFromNotificationData } from "./notification-route";

export async function registerForPush(_userId: string): Promise<void> {}

export async function unregisterPush(): Promise<void> {}

export function useNotificationRouting(_ready: boolean) {}

/** Native: called when a push arrives while the app is open. Never fires on web. */
export function onPushReceived(_cb: () => void): () => void {
  return () => {};
}
