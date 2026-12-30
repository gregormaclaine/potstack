"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import PushExplanation from "@/components/ui/PushExplanation";
import { usePushDevice } from "@/hooks/usePushDevice";
import { PUSH_COPY } from "@/lib/pushCopy";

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
          <h2 id="push-card-title" className="mb-1 font-medium text-zinc-100">
            {PUSH_COPY[state].title}
          </h2>
          <PushExplanation state={state} />
          {state === "off" && (
            <Button className="mt-3" loading={busy} onClick={enable}>
              Turn on Push
            </Button>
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
