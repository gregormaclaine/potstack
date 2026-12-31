"use client";

import Link from "next/link";
import Button from "@/components/ui/Button";
import { useReturnToSessions } from "@/hooks/useReturnToSessions";

/** Returns to the sessions list where the user left it. Opened in a new tab, it is the plain sessions page. */
export default function BackToSessionsLink() {
  const returnToSessions = useReturnToSessions();

  return (
    <Link
      href="/sessions"
      onNavigate={(event) => {
        event.preventDefault();
        returnToSessions();
      }}
    >
      <Button variant="ghost" size="sm">← Back to Sessions</Button>
    </Link>
  );
}
