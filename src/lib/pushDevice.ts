import type { Session } from "next-auth";

// Browser-side operations that make this device a Push Device or stop it being one.

export type PushState = "unsupported" | "not-installed" | "denied" | "off" | "on";

const REQUEST_TIMEOUT_MS = 5000;

/** The last user and endpoint this device registered, so that it needn't do so again. */
const REGISTRATION_KEY = "push-device-registration";

// Next inlines this at build time. Undefined or empty means Push is not configured.
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/**
 * The user this device may be a Push Device for. Null when Push is not
 * configured, when signed out, and while impersonating: an admin's own device
 * must never be registered to the user they impersonate.
 */
export function getPushUserId(session: Session | null): string | null {
  if (!VAPID_PUBLIC_KEY || !session || session.isImpersonating) return null;
  return session.user.id;
}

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

function describeRegistration(userId: string, endpoint: string): string {
  return JSON.stringify({ userId, endpoint });
}

function isRememberedRegistration(userId: string, endpoint: string): boolean {
  try {
    return window.localStorage.getItem(REGISTRATION_KEY) === describeRegistration(userId, endpoint);
  } catch {
    // Browser storage is unavailable, so register again to be safe.
    return false;
  }
}

function rememberRegistration(userId: string, endpoint: string): void {
  try {
    window.localStorage.setItem(REGISTRATION_KEY, describeRegistration(userId, endpoint));
  } catch {
    // Registered again on the next load.
  }
}

function forgetRegistration(): void {
  try {
    window.localStorage.removeItem(REGISTRATION_KEY);
  } catch {
    // The endpoint it holds is never used again, so it can't match anyway.
  }
}

async function registerSubscription(userId: string, subscription: PushSubscription): Promise<void> {
  await callApi("POST", subscription.toJSON());
  rememberRegistration(userId, subscription.endpoint);
}

/**
 * Makes sure that a device with Push on is the signed-in user's Push Device,
 * which moves a shared phone to whoever uses it now. Does nothing if Push is off
 * or the device is already registered to them. Never prompts and never rejects.
 */
export async function syncPushDevice(userId: string): Promise<void> {
  try {
    if (!isPushSupported() || Notification.permission !== "granted") return;
    const subscription = await getSubscription();
    if (!subscription || isRememberedRegistration(userId, subscription.endpoint)) return;
    await registerSubscription(userId, subscription);
  } catch (error) {
    console.error("Failed to register this Push Device", error);
  }
}

/** Reads this device's Push state. Never prompts and never contacts the server. */
export async function readPushState(): Promise<PushState> {
  // Checked first: iOS browsers hide the push APIs entirely until installed.
  if (isIOS() && !isInstalledApp()) return "not-installed";
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";

  try {
    return (await getSubscription()) ? "on" : "off";
  } catch {
    return "off";
  }
}

/** Must be called straight from a user tap: it can show the permission prompt. */
export async function enablePush(userId: string): Promise<PushState> {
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
    await registerSubscription(userId, subscription);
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
  forgetRegistration();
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
