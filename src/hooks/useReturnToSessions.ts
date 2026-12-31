import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { beginReturn, tabStorage } from "@/lib/list-position";

/** Gives a function that goes back to the sessions list where the user left it. */
export function useReturnToSessions(): () => void {
  const router = useRouter();
  return useCallback(() => router.push(beginReturn(tabStorage)), [router]);
}
