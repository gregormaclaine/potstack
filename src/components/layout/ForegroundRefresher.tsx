"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hasNavigation } from "@/lib/navigation";
import { loadUnreadCount } from "@/lib/unreadCount";

const MIN_INTERVAL_MS = 30_000;

/** Brings the page and the Unread count up to date when the app returns to the foreground. */
export default function ForegroundRefresher() {
  const router = useRouter();
  const enabled = hasNavigation(usePathname());
  const lastRefreshAt = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;

    async function refresh() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (lastRefreshAt.current !== null && now - lastRefreshAt.current < MIN_INTERVAL_MS) return;
      lastRefreshAt.current = now;

      // The count goes first to prove the server is reachable: when a refresh
      // can't reach it, Next reloads the whole page, losing any half-filled form.
      if (await loadUnreadCount()) {
        router.refresh();
      } else {
        lastRefreshAt.current = null;
      }
    }

    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [enabled, router]);

  return null;
}
