import { signOut } from "next-auth/react";
import { disablePushBestEffort } from "@/lib/pushDevice";

/**
 * Signs out, first turning Push off on this device so the next person to use it
 * doesn't receive this user's Pushes. Removing the Push Device needs the session,
 * so the order matters.
 */
export async function signOutDevice(): Promise<void> {
  await disablePushBestEffort();
  await signOut({ callbackUrl: "/" });
}
