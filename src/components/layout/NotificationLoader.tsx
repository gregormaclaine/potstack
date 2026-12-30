"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { loadUnreadCount } from "@/lib/unreadCount";

export default function NotificationLoader() {
  const pathname = usePathname();

  useEffect(() => {
    void loadUnreadCount();
  }, [pathname]);

  return null;
}
