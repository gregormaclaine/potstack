"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import {
  SECTIONS,
  getPageNavigation,
  hasNavigation,
  isWithin,
  type SectionHref,
} from "@/lib/navigation";

const ICON_PATHS: Record<SectionHref, string> = {
  "/dashboard":
    "M3 12l9-9 9 9M5 10v10a1 1 0 001 1h3v-6h6v6h3a1 1 0 001-1V10",
  "/sessions":
    "M8 3v4M16 3v4M4 10h16M6 5h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z",
  "/players":
    "M16 20v-1a4 4 0 00-4-4H6a4 4 0 00-4 4v1M9 11a4 4 0 100-8 4 4 0 000 8zM22 20v-1a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
  "/breakdowns": "M4 20V10M10 20V4M16 20v-7M22 20H2",
};

/** Phone navigation between the main sections. Desktop uses the Navbar. */
export default function TabBar() {
  const pathname = usePathname();

  if (!hasNavigation(pathname)) return null;

  const { parent } = getPageNavigation(pathname);

  return (
    <nav
      aria-label="Main"
      data-viewport-edge="bottom"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800 bg-zinc-950 px-safe-0 pb-safe sm:hidden"
    >
      {/* The border sits outside the h-14 row, so pull the row up over it. */}
      <ul className="-mt-px flex h-14">
        {SECTIONS.map(({ href, label }) => {
          // A Shared Session lives outside /sessions but belongs to that tab.
          const active = parent === href || isWithin(pathname, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  active ? "text-emerald-400" : "text-zinc-400"
                )}
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d={ICON_PATHS[href]} />
                </svg>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
