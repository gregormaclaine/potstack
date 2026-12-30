"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { usePushDevice } from "@/hooks/usePushDevice";

const DISMISSED_KEY = "push-card-dismissed";

function readDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "true";
  } catch {
    // Browser storage is unavailable, so nothing can have been remembered.
    return false;
  }
}

function rememberDismissed(): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, "true");
  } catch {
    // Dismissed until the next load only.
  }
}

export default function PushCard() {
  const { state, busy, error, enable } = usePushDevice();
  // Safe to differ from the server: nothing renders until the Push state is known.
  const [dismissed, setDismissed] = useState(readDismissed);

  if (dismissed || state === null || state === "on" || state === "unsupported") return null;

  function dismiss() {
    rememberDismissed();
    setDismissed(true);
  }

  return (
    <section
      aria-labelledby="push-card-title"
      className="mb-6 rounded-xl border border-emerald-800/60 bg-emerald-950/30 py-4 pl-4 pr-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-sm text-zinc-400">
          {state === "off" && (
            <>
              <h2 id="push-card-title" className="font-medium text-zinc-100">
                Turn on Push
              </h2>
              <p className="mt-1">
                Get your Notifications on this device, even when PotStack is closed.
              </p>
              <Button className="mt-3" loading={busy} onClick={enable}>
                Turn on Push
              </Button>
            </>
          )}
          {state === "not-installed" && (
            <>
              <h2 id="push-card-title" className="font-medium text-zinc-100">
                Get Push on this device
              </h2>
              <p className="mt-1">On iPhone and iPad, Push only works in the Installed App. To get it:</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Tap the Share button in your browser.</li>
                <li>Choose Add to Home Screen, then tap Add.</li>
                <li>Open PotStack from your home screen and turn Push on.</li>
              </ol>
            </>
          )}
          {state === "denied" && (
            <>
              <h2 id="push-card-title" className="font-medium text-zinc-100">
                Notifications are blocked
              </h2>
              <p className="mt-1">This device won&apos;t let PotStack send you a Push. To allow it:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>
                  On iPhone and iPad, open the Settings app, tap Notifications, then PotStack, and
                  turn on Allow Notifications.
                </li>
                <li>In any other browser, allow notifications for this site in its site settings.</li>
              </ul>
              <p className="mt-2">Then come back here to turn Push on.</p>
            </>
          )}
          {error && (
            <p role="alert" className="mt-3 text-xs text-red-400">
              {error}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={dismiss}
          className="-mt-3 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            className="h-4 w-4"
          >
            <path d="M5 5l10 10M15 5L5 15" />
          </svg>
        </button>
      </div>
    </section>
  );
}
