import { create } from "zustand";
import { setIconBadge } from "@/lib/iconBadge";

interface NotificationState {
  unreadCount: number;
  /** Also sets the app icon badge, so that it always matches the bell. */
  setUnreadCount: (count: number) => void;
  decrementCount: (by?: number) => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  unreadCount: 0,
  setUnreadCount: (count) => {
    set({ unreadCount: count });
    setIconBadge(count);
  },
  decrementCount: (by = 1) => get().setUnreadCount(Math.max(0, get().unreadCount - by)),
}));
