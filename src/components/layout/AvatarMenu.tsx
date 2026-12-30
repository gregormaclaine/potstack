"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { clsx } from "clsx";
import UserAvatar from "@/components/ui/UserAvatar";
import { signOutDevice } from "@/lib/signOutDevice";

/** The phone account menu: opens on tap, closes on a tap elsewhere or Escape. */
export default function AvatarMenu() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: PointerEvent) {
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const links = [
    { href: "/profile", label: "Profile" },
    { href: "/settings", label: "Settings" },
    ...(session?.user?.isAdmin ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  return (
    <div ref={containerRef} className="relative -mr-2 shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Account menu"
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center"
      >
        <UserAvatar avatarId={session?.user?.avatar} size="sm" />
      </button>
      {open && (
        <div
          onClick={() => setOpen(false)}
          className="absolute right-0 top-full min-w-48 rounded-xl border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
        >
          {session?.user && (
            <p className="border-b border-zinc-800 px-4 py-2.5 text-sm font-bold text-zinc-200">
              @{session.user.name}
            </p>
          )}
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={clsx(
                "flex min-h-11 items-center px-4 text-sm active:bg-zinc-800",
                pathname === href ? "text-zinc-100" : "text-zinc-400"
              )}
            >
              {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => signOutDevice()}
            className="min-h-11 w-full px-4 text-left text-sm text-zinc-400 active:bg-zinc-800"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
