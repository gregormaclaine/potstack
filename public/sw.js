// PotStack service worker. It exists only so this browser can be a Push Device.
// Keep it free of fetch handlers and caching: the app has no offline behaviour.
// The payload is built in src/lib/sendPush.ts.

// The same as FEED_URL in src/lib/sendPush.ts, which a worker can't import.
const FEED_URL = "/notifications";
// The same as PUSH_RECEIVED_MESSAGE in src/components/layout/NotificationLoader.tsx.
const PUSH_RECEIVED_MESSAGE = "push-received";

// Take over open windows straight away: notificationclick can only navigate a
// window this worker controls, and the one that turned Push on isn't yet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const payload = readPayload(event);
  event.waitUntil(Promise.all([showPush(payload), updateUnreadCount(payload.badge)]));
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

// The badge goes first, so that an open window's newer count is what stays.
async function updateUnreadCount(count) {
  await setBadge(count);
  await tellOpenWindows();
}

async function tellOpenWindows() {
  try {
    const openWindows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const openWindow of openWindows) openWindow.postMessage({ type: PUSH_RECEIVED_MESSAGE });
  } catch {
    // Windows catch up on their next refresh; this must not fail the Push.
  }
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
  if (await showInOpenWindow(url)) return;
  try {
    await self.clients.openWindow(url);
  } catch (error) {
    console.error("Failed to open PotStack from a Push", error);
  }
}

// Resolves to whether an open window now shows the URL. Browsers refuse to
// navigate a window this worker doesn't control.
async function showInOpenWindow(url) {
  try {
    const [openWindow] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!openWindow) return false;
    await openWindow.focus();
    await openWindow.navigate(url);
    return true;
  } catch {
    return false;
  }
}
