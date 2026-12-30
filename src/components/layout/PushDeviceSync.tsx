"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { getPushUserId, syncPushDevice } from "@/lib/pushDevice";

/** Keeps this device, if Push is on, registered to whoever is signed in. */
export default function PushDeviceSync() {
  const { data: session } = useSession();
  const userId = getPushUserId(session);

  useEffect(() => {
    if (userId !== null) void syncPushDevice(userId);
  }, [userId]);

  return null;
}
