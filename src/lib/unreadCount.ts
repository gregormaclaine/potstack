import { useNotificationStore } from "@/stores/notificationStore";

let latestRequest = 0;

/**
 * Fetches the Unread count into the store. Resolves to whether the server
 * answered with a count; never rejects.
 */
export async function loadUnreadCount(): Promise<boolean> {
  const request = ++latestRequest;
  try {
    const res = await fetch("/api/notifications/count");
    if (!res.ok) return false;
    const data: { count: number } = await res.json();
    // A slower, older response must not overwrite a newer count.
    if (request === latestRequest) useNotificationStore.getState().setUnreadCount(data.count);
    return true;
  } catch {
    // Offline, or signed out and redirected to the login page.
    return false;
  }
}
