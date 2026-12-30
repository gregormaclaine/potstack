"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { loadUnreadCount } from "@/lib/unreadCount";

/** The same as PUSH_RECEIVED_MESSAGE in public/sw.js, which can't import this. */
const PUSH_RECEIVED_MESSAGE = "push-received";

function isPushReceivedMessage(data: unknown): boolean {
  return typeof data === "object" && data !== null && "type" in data && data.type === PUSH_RECEIVED_MESSAGE;
}

/** Loads the Unread count on every page change and whenever a Push arrives. */
export default function NotificationLoader() {
  const pathname = usePathname();

  useEffect(() => {
    void loadUnreadCount();
  }, [pathname]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const { serviceWorker } = navigator;
    function handleMessage(event: MessageEvent<unknown>) {
      if (isPushReceivedMessage(event.data)) void loadUnreadCount();
    }
    serviceWorker.addEventListener("message", handleMessage);
    return () => serviceWorker.removeEventListener("message", handleMessage);
  }, []);

  return null;
}
