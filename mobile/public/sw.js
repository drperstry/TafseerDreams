/* Web push service worker (web build only; Expo copies mobile/public to the site root).
 * Payload (from supabase/functions/_shared/push.ts):
 *   { title, body, tag?, url, data }
 * `tag` is the conversation id, so new messages in one chat replace the previous banner.
 * `url` is the app path for the notification (same routing as notification-route.ts). */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch (e) {
    p = { body: event.data ? event.data.text() : "" };
  }
  const options = {
    body: p.body || "",
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    data: { url: p.url || "/notifications", data: p.data || {} },
  };
  if (p.tag) {
    options.tag = String(p.tag);
    options.renotify = true;
  }
  event.waitUntil(Promise.all([
    self.registration.showNotification(p.title || "", options),
    // Open tabs refresh their unread badges (onPushReceived in push.web.ts).
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => list.forEach((c) => c.postMessage({ type: "push" }))),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || "/notifications";
  const target = new URL(path, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const client = list.find((c) => new URL(c.url).origin === self.location.origin);
    if (client) {
      // The open app navigates in place (no reload) via its message listener.
      await client.focus();
      client.postMessage({ type: "navigate", url: target.pathname + target.search });
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});
