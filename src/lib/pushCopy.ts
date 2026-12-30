import type { PushState } from "@/lib/pushDevice";

export interface PushCopy {
  title: string;
  summary: string;
  /** What the user can do about it: steps to follow in order, or alternatives. */
  help?: { ordered: boolean; items: string[]; closing?: string };
}

const SWITCHABLE_SUMMARY = "Get your Notifications on this device, even when PotStack is closed.";

/** How every Push state is explained to the user, wherever Push controls appear. */
export const PUSH_COPY: Record<PushState, PushCopy> = {
  on: { title: "Push is on", summary: SWITCHABLE_SUMMARY },
  off: { title: "Turn on Push", summary: SWITCHABLE_SUMMARY },
  unsupported: {
    title: "Push isn't available",
    summary: "This browser can't receive Pushes. On iPhone and iPad, Push needs iOS 16.4 or later.",
  },
  "not-installed": {
    title: "Get Push on this device",
    summary: "On iPhone and iPad, Push only works in the Installed App. To get it:",
    help: {
      ordered: true,
      items: [
        "Tap the Share button in your browser.",
        "Choose Add to Home Screen, then tap Add.",
        "Open PotStack from your home screen and turn Push on.",
      ],
    },
  },
  denied: {
    title: "Notifications are blocked",
    summary: "This device won't let PotStack send you a Push. To allow it:",
    help: {
      ordered: false,
      items: [
        "On iPhone and iPad, open the Settings app, tap Notifications, then PotStack, and turn on Allow Notifications.",
        "In any other browser, allow notifications for this site in its site settings.",
      ],
      closing: "Then come back here to turn Push on.",
    },
  },
};
