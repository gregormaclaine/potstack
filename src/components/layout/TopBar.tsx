"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AvatarMenu from "@/components/layout/AvatarMenu";
import UnreadBadge from "@/components/layout/UnreadBadge";
import { useReturnToSessions } from "@/hooks/useReturnToSessions";
import { SECTIONS, getPageNavigation, hasNavigation } from "@/lib/navigation";

/** Phone header: page title, Notifications bell and account menu. Desktop uses the Navbar. */
export default function TopBar() {
  const pathname = usePathname();
  const returnToSessions = useReturnToSessions();

  if (!hasNavigation(pathname)) return null;

  const { title, parent } = getPageNavigation(pathname);
  const isSessionPage = /^\/(sessions|accepted-sessions)\/\d+/.test(pathname);
  const parentSection = SECTIONS.find(({ href }) => href === parent);

  return (
    <header data-viewport-edge="top" className="fixed top-0 left-0 right-0 z-40 border-b border-zinc-800 bg-zinc-950/90 pt-safe backdrop-blur-sm sm:hidden">
      <div className="flex h-14 items-center px-safe-4">
        {parentSection && (
          <Link
            href={parentSection.href}
            aria-label={`Back to ${parentSection.label}`}
            onNavigate={(event) => {
              // From a Session, back means the list where the user left it.
              if (!isSessionPage) return;
              event.preventDefault();
              returnToSessions();
            }}
            className="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center text-zinc-300"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
            </svg>
          </Link>
        )}
        <p className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight text-zinc-100">
          {title}
        </p>
        <Link
          href="/notifications"
          className="relative flex h-11 w-11 shrink-0 items-center justify-center text-zinc-300"
        >
          <span className="sr-only">Notifications</span>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" />
          </svg>
          <span className="absolute left-4 top-1 flex">
            <UnreadBadge />
          </span>
        </Link>
        {/* Keyed so that navigating by any route closes an open menu. */}
        <AvatarMenu key={pathname} />
      </div>
    </header>
  );
}
