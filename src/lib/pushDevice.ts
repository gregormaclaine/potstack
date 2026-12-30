// Browser-side operations that make this device a Push Device or stop it being one.

export type PushState = "unsupported" | "not-installed" | "denied" | "off" | "on";

const REQUEST_TIMEOUT_MS = 5000;

// Next inlines this at build time. Undefined or empty means Push is not configured.
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export const isPushConfigured = Boolean(VAPID_PUBLIC_KEY);

function isIOS(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    // iPadOS identifies itself as a Mac.
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

function isInstalledApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches;
}

function isPushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function getSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

async function callApi(method: "POST" | "DELETE", body: PushSubscriptionJSON): Promise<void> {
  const res = await fetch("/api/push-devices", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${method} /api/push-devices failed with ${res.status}`);
}

/**
 * Reads this device's Push state. Never prompts.
 *
 * A device that is already subscribed is registered again, because the browser
 * can't tell whose Push Device it is: this moves a shared phone to whoever is
 * signed in now.
 */
export async function readPushState(): Promise<PushState> {
  // Checked first: iOS browsers hide the push APIs entirely until installed.
  if (isIOS() && !isInstalledApp()) return "not-installed";
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";

  try {
    const subscription = await getSubscription();
    if (!subscription) return "off";
    await callApi("POST", subscription.toJSON());
    return "on";
  } catch {
    return "off";
  }
}

/** Must be called straight from a user tap: it can show the permission prompt. */
export async function enablePush(): Promise<PushState> {
  // Before anything else is awaited, or Safari no longer counts this as a tap.
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "denied";
  if (permission !== "granted") return "off";

  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;

  // A leftover subscription may belong to an old VAPID key, which makes subscribe throw.
  const leftover = await registration.pushManager.getSubscription();
  await leftover?.unsubscribe();

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: VAPID_PUBLIC_KEY,
  });
  try {
    await callApi("POST", subscription.toJSON());
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
  return "on";
}

/** Throws, leaving Push on, if the server can't be told. */
export async function disablePush(): Promise<void> {
  const subscription = await getSubscription();
  if (!subscription) return;
  await callApi("DELETE", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

/**
 * Turns Push off as far as possible without ever throwing. Unsubscribing alone
 * already stops Pushes reaching the device, so it happens even if the server
 * can't be told.
 */
export async function disablePushBestEffort(): Promise<void> {
  try {
    await disablePush();
  } catch (error) {
    console.error("Failed to remove this Push Device", error);
    try {
      await (await getSubscription())?.unsubscribe();
    } catch {
      // Nothing more can be done from here.
    }
  }
}
