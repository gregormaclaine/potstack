"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { beginReturn } from "@/lib/list-position";

/** Returns to the sessions list where the user left it. Opened in a new tab, it is the plain sessions page. */
export default function BackToSessionsLink() {
  const router = useRouter();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    router.push(beginReturn(sessionStorage));
  }

  return (
    <Link href="/sessions" onClick={handleClick}>
      <Button variant="ghost" size="sm">← Back to Sessions</Button>
    </Link>
  );
}
