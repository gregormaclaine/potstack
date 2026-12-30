"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  disablePush,
  enablePush,
  getPushUserId,
  readPushState,
  type PushState,
} from "@/lib/pushDevice";

/** The Push state and switches of this device, whether or not it is a Push Device. */
interface PushControls {
  /** Null when Push controls must be hidden: not configured, impersonating, or not known yet. */
  state: PushState | null;
  busy: boolean;
  error: string | null;
  /** Call straight from a user tap: it can show the permission prompt. */
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

export function usePushDevice(): PushControls {
  const { data: session } = useSession();
  const userId = getPushUserId(session);
  const available = userId !== null;
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    void readPushState().then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [available]);

  // An Installed App has no reload button, so notice when the user comes back
  // from unblocking notifications in the system settings.
  useEffect(() => {
    if (!available || state !== "denied") return;
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") void readPushState().then(setState);
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [available, state]);

  async function enable() {
    if (userId === null) return;
    await run(() => enablePush(userId), "Couldn't turn Push on. Please try again.");
  }

  async function run(action: () => Promise<PushState>, failureMessage: string) {
    setBusy(true);
    setError(null);
    try {
      setState(await action());
    } catch (cause) {
      console.error(failureMessage, cause);
      setError(failureMessage);
    } finally {
      setBusy(false);
    }
  }

  return {
    state: available ? state : null,
    busy,
    error,
    enable,
    disable: () =>
      run(async () => {
        await disablePush();
        return "off";
      }, "Couldn't turn Push off. Please try again."),
  };
}
