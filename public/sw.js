// PotStack service worker. It exists only so this browser can be a Push Device.
// Keep it free of fetch handlers and caching: the app has no offline behaviour.
// The payload is built in src/lib/sendPush.ts.

const FEED_URL = "/notifications";

// Take over open windows straight away: notificationclick can only navigate a
// window this worker controls, and the one that turned Push on isn't yet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const payload = readPayload(event);
  event.waitUntil(Promise.all([showPush(payload), setBadge(payload.badge)]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openApp(event.notification.data?.url ?? FEED_URL));
});

// iOS revokes devices that receive a Push without showing it, so an unreadable
// payload must still produce something to show.
function readPayload(event) {
  try {
    return event.data?.json() ?? {};
  } catch {
    return {};
  }
}

function showPush({ title, body, url, tag }) {
  return self.registration.showNotification(title ?? "PotStack", {
    body: body ?? "You have a new notification",
    icon: "/icon-192.png",
    tag,
    data: { url: url ?? FEED_URL },
  });
}

async function setBadge(count) {
  if (typeof count !== "number" || !("setAppBadge" in self.navigator)) return;
  try {
    await self.navigator.setAppBadge(count);
  } catch {
    // The badge is a nicety; it must not fail the Push.
  }
}

async function openApp(url) {
  const [openWindow] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (!openWindow) {
    await self.clients.openWindow(url);
    return;
  }
  try {
    await openWindow.focus();
  } finally {
    await openWindow.navigate(url);
  }
}
