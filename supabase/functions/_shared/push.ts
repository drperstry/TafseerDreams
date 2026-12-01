import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { notificationPath } from "./notification-path.ts";
import { chunk } from "./text.ts";
import { sendWebPush, vapidFromEnv, type WebPushSubscription } from "./webpush.ts";

// Expo Push Service: free, handles APNs + FCM for us.
const EXPO_URL = "https://exp.host/--/api/v2/push/send";

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  threadId?: string;
}

export async function pushToUsers(db: SupabaseClient, userIds: string[], msg: PushMessage): Promise<number> {
  if (userIds.length === 0) return 0;
  let sent = 0;
  for (const ids of chunk(userIds, 500)) {
    const { data: rows } = await db.from("push_tokens").select("token").in("user_id", ids);
    const tokens = (rows ?? []).map((r) => r.token as string);
    sent += await pushToTokens(db, tokens, msg);
    sent += await pushToWeb(db, ids, msg);
  }
  return sent;
}

/** Web build: browser subscriptions (VAPID). Skipped when the VAPID secrets are not set. */
export async function pushToWeb(db: SupabaseClient, userIds: string[], msg: PushMessage): Promise<number> {
  const keys = vapidFromEnv();
  if (!keys || userIds.length === 0) return 0;
  const { data: rows } = await db.from("web_push_subscriptions").select("endpoint, p256dh, auth").in("user_id", userIds);
  const subs = (rows ?? []) as WebPushSubscription[];
  if (subs.length === 0) return 0;
  // The service worker shows title/body, collapses by tag and opens `url` on click.
  const payload = {
    title: msg.title,
    body: msg.body,
    tag: msg.threadId ?? undefined,
    url: notificationPath(msg.data),
    data: msg.data ?? {},
  };
  let sent = 0;
  const dead: string[] = [];
  for (const batch of chunk(subs, 20)) {
    const results = await Promise.all(batch.map((s) => sendWebPush(s, payload, keys)));
    results.forEach((r, i) => {
      if (r === "ok") sent++;
      else if (r === "gone") dead.push(batch[i].endpoint);
    });
  }
  if (dead.length) await db.from("web_push_subscriptions").delete().in("endpoint", dead);
  return sent;
}

export async function pushToTokens(db: SupabaseClient, tokens: string[], msg: PushMessage): Promise<number> {
  let sent = 0;
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  for (const batch of chunk(tokens, 100)) {
    const messages = batch.map((to) => ({
      to,
      title: msg.title,
      body: msg.body,
      data: msg.data ?? {},
      sound: "default",
      threadId: msg.threadId,
      channelId: "default",
    }));
    let res: Response;
    try {
      res = await fetch(EXPO_URL, { method: "POST", headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      console.error("expo push timeout/error", e);
      continue;
    }
    if (!res.ok) {
      console.error("expo push failed", res.status, await res.text());
      continue;
    }
    const { data } = await res.json();
    const dead: string[] = [];
    (data ?? []).forEach((t: any, i: number) => {
      if (t.status === "ok") sent++;
      else if (t.details?.error === "DeviceNotRegistered") dead.push(batch[i]);
    });
    if (dead.length) await db.from("push_tokens").delete().in("token", dead);
  }
  return sent;
}
