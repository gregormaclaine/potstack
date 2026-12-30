"use client";

import { useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { clsx } from "clsx";
import { hasNavigation } from "@/lib/navigation";

export default function ImpersonationBanner() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);

  if (!session?.isImpersonating) return null;

  async function handleStop() {
    setLoading(true);
    try {
      await fetch("/api/admin/impersonate", { method: "DELETE" });
      await update({ impersonation: null });
      router.push("/admin");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {/* Phones: room for the end of the page to scroll clear of the banner. */}
      <div className="h-20 sm:hidden" aria-hidden="true" />
      <div
        data-viewport-edge="bottom"
        className={clsx(
          "fixed left-0 right-0 z-50 flex items-center justify-between gap-3 border-t border-amber-500/40 bg-amber-950/90 px-safe-4 pt-2.5 backdrop-blur-sm",
          hasNavigation(pathname)
            ? "bottom-tab-bar pb-2.5 sm:bottom-0 sm:pb-safe-2.5"
            : "bottom-0 pb-safe-2.5"
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
          <span className="font-semibold text-amber-400">Impersonating</span>
          <span className="font-bold text-white">{session.user.name}</span>
          <span className="text-amber-500/60">·</span>
          <span className="text-amber-300/70">
            Logged in as <span className="font-medium text-amber-300">{session.impersonatorName}</span>
          </span>
        </div>
        <button
          onClick={handleStop}
          disabled={loading}
          className="shrink-0 rounded border border-amber-500/50 px-3 py-1 text-xs font-medium text-amber-300 transition hover:border-amber-400 hover:bg-amber-500/10 hover:text-amber-200 disabled:opacity-50"
        >
          {loading ? "Stopping..." : "Stop Impersonating"}
        </button>
      </div>
    </>
  );
}
