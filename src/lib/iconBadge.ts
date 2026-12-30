/** Shows the Unread count on the Installed App's icon, where the browser supports it. */
export function setIconBadge(count: number): void {
  if (typeof navigator === "undefined" || !("setAppBadge" in navigator)) return;
  const update = count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge();
  // Browsers may refuse, e.g. iOS without notification permission. That's fine.
  update.catch(() => {});
}
