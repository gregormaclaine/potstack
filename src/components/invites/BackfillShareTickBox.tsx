import type { ReactNode } from "react";
import { countPastSessions } from "@/lib/backfillShare";

/**
 * The tick box that offers a Backfill Share along with a Player Link: "Also share
 * N past sessions", followed by who with and when (the children).
 */
export default function BackfillShareTickBox({
  sessionCount,
  checked,
  onChange,
  children,
}: {
  /** How many Sessions the Backfill Share would hold right now. */
  sessionCount: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 transition-colors hover:border-zinc-600">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 cursor-pointer accent-emerald-500"
      />
      <span className="text-sm text-zinc-300">
        Also share{" "}
        <span className="font-medium text-zinc-100">{countPastSessions(sessionCount)}</span>{" "}
        {children}
      </span>
    </label>
  );
}
