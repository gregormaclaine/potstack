"use client";

import { clsx } from "clsx";
import { usePushDevice } from "@/hooks/usePushDevice";
import type { PushState } from "@/lib/pushDevice";

const EXPLANATIONS: Record<Exclude<PushState, "on" | "off">, string> = {
  unsupported:
    "This browser can't receive Pushes. On iPhone and iPad, Push needs iOS 16.4 or later.",
  "not-installed":
    "On iPhone and iPad, Push only works in the Installed App. Tap the Share button, choose Add to Home Screen, then open PotStack from there and turn Push on.",
  denied:
    "Notifications are blocked for PotStack on this device. Allow them in your device or browser settings, then come back here to turn Push on.",
};

export default function PushSettingsSection() {
  const { state, busy, error, enable, disable } = usePushDevice();
  if (state === null) return null;

  const on = state === "on";
  const switchable = on || state === "off";

  return (
    <section>
      <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">
        Notifications
      </h2>
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="push-switch-label" className="text-sm font-medium text-zinc-200">
              Push on this device
            </p>
            <p id="push-switch-description" className="mt-0.5 text-xs text-zinc-500">
              {switchable
                ? "Get your Notifications on this device, even when PotStack is closed"
                : EXPLANATIONS[state]}
            </p>
          </div>
          {switchable && (
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-labelledby="push-switch-label"
              aria-describedby="push-switch-description"
              disabled={busy}
              onClick={on ? disable : enable}
              className={clsx(
                "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-wait disabled:opacity-60",
                on ? "bg-emerald-500" : "bg-zinc-700",
              )}
            >
              <span
                className={clsx(
                  "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg transition-transform duration-200",
                  on ? "translate-x-5" : "translate-x-0",
                )}
              />
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
