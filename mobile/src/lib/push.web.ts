// Web build: browser push via the Push API + VAPID (service worker at /sw.js, from mobile/public).
// Skipped silently when EXPO_PUBLIC_VAPID_PUBLIC_KEY is not set or the browser has no Push API
// (e.g. iOS Safari when the site is not installed to the home screen).
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { VAPID_PUBLIC_KEY } from "./config";
import { supabase } from "./supabase";

export { routeFromNotificationData } from "./notification-route";

let endpoint: string | null = null;
let cancelPrompt: (() => void) | null = null;

function supported(): boolean {
  return !!VAPID_PUBLIC_KEY && typeof window !== "undefined" && typeof navigator !== "undefined"
    && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const x = new Uint8Array(a);
  return x.every((v, i) => v === b[i]);
}

async function subscribe(reg: ServiceWorkerRegistration): Promise<void> {
  const key = keyBytes(VAPID_PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => false); // VAPID key was rotated
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
  // SQL hands the endpoint over if it still belongs to whoever used this browser before.
  const { error } = await supabase.rpc("claim_web_push", { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
  if (!error) endpoint = json.endpoint;
}

/** Called after sign-in. Browsers only show the permission prompt from a user gesture,
 *  so when permission is still undecided we ask on the user's next tap. */
export async function registerForPush(_userId: string): Promise<void> {
  if (!supported()) return;
  const reg = await navigator.serviceWorker.register("/sw.js");
  if (Notification.permission === "granted") return subscribe(reg);
  if (Notification.permission === "denied" || cancelPrompt) return;
  const onTap = () => {
    cancelPrompt?.();
    Notification.requestPermission()
      .then((p) => (p === "granted" ? subscribe(reg) : undefined))
      .catch(() => {});
  };
  window.addEventListener("click", onTap, true);
  cancelPrompt = () => {
    window.removeEventListener("click", onTap, true);
    cancelPrompt = null;
  };
}

/** Before sign-out: stop pushes for this account in this browser. */
export async function unregisterPush(): Promise<void> {
  cancelPrompt?.();
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  const ep = endpoint ?? sub?.endpoint ?? null;
  if (ep) await supabase.from("web_push_subscriptions").delete().eq("endpoint", ep).then(() => {}, () => {});
  await sub?.unsubscribe().catch(() => false);
  endpoint = null;
}

function onWorkerMessage(cb: (msg: { type?: string; url?: string }) => void): () => void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return () => {};
  const handler = (e: MessageEvent) => cb((e.data ?? {}) as { type?: string; url?: string });
  navigator.serviceWorker.addEventListener("message", handler);
  return () => navigator.serviceWorker.removeEventListener("message", handler);
}

/** A notification clicked while the app is open: the service worker focuses this tab and
 *  asks it to navigate (no page reload). Closed tabs are opened at the URL directly. */
export function useNotificationRouting(ready: boolean) {
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => onWorkerMessage((m) => {
    if (m.type === "navigate" && typeof m.url === "string" && m.url.startsWith("/") && !m.url.startsWith("//")) setPending(m.url);
  }), []);
  useEffect(() => {
    if (!ready || !pending) return;
    setPending(null);
    router.navigate(pending as any);
  }, [ready, pending]);
}

/** Called when a push arrives while the app is open (refreshes unread badges). */
export function onPushReceived(cb: () => void): () => void {
  return onWorkerMessage((m) => {
    if (m.type === "push") cb();
  });
}
