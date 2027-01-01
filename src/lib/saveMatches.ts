import { prisma } from "@/lib/prisma";
import { computeAndSaveBreakdownStats } from "@/lib/computeBreakdownStats";
import { retryOnConstraintConflict } from "@/lib/constraintConflict";
import { loadMatchState, type MatchAccessFailure } from "@/lib/loadMatchState";
import { planMatches, type MatchChange, type MatchPlan, type MatchPlayer, type MatchRefusal } from "@/lib/matching";

export type SaveMatchesResult =
  | {
      ok: true;
      counts: Extract<MatchPlan, { ok: true }>["counts"];
      /** Who each changed Player is now. One left with no Match is not in it. */
      matches: { fromPlayerId: number; player: MatchPlayer }[];
    }
  | MatchAccessFailure
  | { ok: false; reason: "refused"; refusals: MatchRefusal[] }
  | { ok: false; reason: "conflict" };

interface SaveMatchesArgs {
  linkId: number;
  /** The user Matching, on either side of the Player Link. */
  userId: number;
  /** Only the rows that change. */
  changes: MatchChange[];
}

/**
 * The only code that creates, changes or deletes Player Equivalences. Applies every change or,
 * if the rules refuse any, none, creating the Players that new names need. Then refreshes the
 * user's breakdown stats once. The route handler that called this captures the tracking event.
 */
export async function saveMatches({ linkId, userId, changes }: SaveMatchesArgs): Promise<SaveMatchesResult> {
  // A request elsewhere can create a Player with the same new name, or delete a chosen one,
  // after they are read here. The write then fails and is run again from what is there by then.
  const attempt = await retryOnConstraintConflict(() =>
    prisma.$transaction(async (tx): Promise<SaveMatchesResult> => {
      // Two Saves could each be allowed alone but clash together, which no constraint catches.
      // Locking the Player Link makes the second wait, and then read what the first saved.
      await tx.$queryRaw`SELECT "id" FROM "PlayerLink" WHERE "id" = ${linkId} FOR NO KEY UPDATE`;

      const loaded = await loadMatchState(linkId, userId, tx);
      if (!loaded.ok) return loaded;

      const plan = planMatches(loaded.state, changes);
      if (!plan.ok) return { ok: false, reason: "refused", refusals: plan.refusals };

      const created =
        plan.create.length > 0
          ? await tx.player.createManyAndReturn({
              data: plan.create.map((name) => ({ name, userId })),
              select: { id: true, name: true },
            })
          : [];
      const createdIds = new Map(created.map((player) => [player.name, player.id]));

      // Replaced rather than updated one by one, so a long Save stays a few queries.
      await tx.playerEquivalence.deleteMany({
        where: { linkId, fromPlayerId: { in: [...plan.remove, ...plan.set.map((row) => row.fromPlayerId)] } },
      });
      await tx.playerEquivalence.createMany({
        data: plan.set.map(({ fromPlayerId, target }) => {
          const toPlayerId = "playerId" in target ? target.playerId : createdIds.get(target.newName);
          if (toPlayerId === undefined) throw new Error("A Match names a new Player that was not created");
          return { fromPlayerId, toPlayerId, linkId };
        }),
      });

      const matches = await tx.playerEquivalence.findMany({
        where: { linkId, fromPlayerId: { in: changes.map((change) => change.fromPlayerId) } },
        select: { fromPlayerId: true, toPlayer: { select: { id: true, name: true } } },
      });
      return {
        ok: true,
        counts: plan.counts,
        matches: matches.map(({ fromPlayerId, toPlayer }) => ({ fromPlayerId, player: toPlayer })),
      };
    }),
  );
  if (!attempt.ok) return { ok: false, reason: "conflict" };
  const result = attempt.value;

  if (result.ok && result.counts.added + result.counts.changed + result.counts.removed > 0) {
    // The Matches are already saved, so a failure here must not be reported as a failed Save.
    try {
      await computeAndSaveBreakdownStats(userId);
    } catch (error) {
      console.error(`Refreshing breakdown stats after Matching through link ${linkId} failed`, error);
    }
  }
  return result;
}
