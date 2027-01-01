import Link from "next/link";
import { loadMatchState } from "@/lib/loadMatchState";
import { countPlayersToMatch } from "@/lib/matching";

interface Props {
  /** The Player Link the Shared Sessions came through, or null once it is deleted. */
  linkId: number | null;
  userId: number;
  /** How many Matches show as unmatched in the Shared Session on screen because they clash there. */
  clashCount?: number;
}

/**
 * How many Players from one Player Link the user has still to Match, leading to the page for it.
 * With everyone Matched, it leads there only for Matches that clash in the Shared Session on screen,
 * which the unmatched count leaves out. Nothing when the link is gone or isn't the user's.
 */
export default async function UnmatchedPlayersPrompt({ linkId, userId, clashCount = 0 }: Props) {
  if (linkId === null) return null;
  const result = await loadMatchState(linkId, userId);
  if (!result.ok) return null;
  const { unmatched } = countPlayersToMatch(result.state);
  if (unmatched === 0 && clashCount === 0) return null;

  return (
    <Link
      href={`/links/${linkId}/matches`}
      className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-blue-900 bg-blue-950/40 px-4 py-3 text-sm text-blue-300 transition-colors hover:bg-blue-950/60"
    >
      <span className="min-w-0 break-words">
        {unmatched > 0 ? (
          <>
            <span className="font-semibold">{unmatched} unmatched player{unmatched !== 1 ? "s" : ""}</span>{" "}
            across your sessions from @{result.otherUsername}
          </>
        ) : (
          <>
            <span className="font-semibold">{clashCount} match{clashCount !== 1 ? "es" : ""}</span>{" "}
            {clashCount !== 1 ? "clash" : "clashes"} in this session
          </>
        )}
      </span>
      <span className="shrink-0 text-blue-400">{unmatched > 0 ? "Match players" : "Review matches"} →</span>
    </Link>
  );
}
