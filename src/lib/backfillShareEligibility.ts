import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  eligibleBackfillShareCounts,
  eligibleForBackfillShare,
  type BackfillShareEntry,
  type SessionInviteStatus,
} from "@/lib/backfillShare";

/**
 * Reads, never writes: what a Backfill Share would Share right now. Creating one is
 * `createBackfillShare`.
 */

/** The Player entries matching `where`, as the Backfill Share rules read them. */
async function readBackfillEntries(
  where: Prisma.SessionPlayerWhereInput,
  db: Prisma.TransactionClient,
): Promise<(BackfillShareEntry & { playerId: number })[]> {
  const entries = await db.sessionPlayer.findMany({
    where,
    select: {
      id: true,
      sessionId: true,
      playerId: true,
      buyIn: true,
      cashOut: true,
      invite: { select: { status: true } },
      acceptedSession: { select: { id: true } },
    },
  });

  return entries.map((entry) => ({
    sessionId: entry.sessionId,
    sessionPlayerId: entry.id,
    playerId: entry.playerId,
    buyIn: entry.buyIn,
    cashOut: entry.cashOut,
    // The column is a plain string that only ever holds a Session Invite status.
    inviteStatus: entry.invite ? (entry.invite.status as SessionInviteStatus) : null,
    hasSharedSession: entry.acceptedSession !== null,
  }));
}

/**
 * Every entry of one of the user's Players in the user's Owned Sessions that a
 * Backfill Share would Share right now. Its length is the count the UI offers.
 * `db` is the transaction to read in when the entries are about to be Shared.
 */
export async function findEligibleBackfillEntries(
  userId: number,
  playerId: number,
  db: Prisma.TransactionClient = prisma,
): Promise<BackfillShareEntry[]> {
  return eligibleForBackfillShare(await readBackfillEntries({ playerId, session: { userId } }, db));
}

/**
 * For every one of the user's Players, how many of the user's Owned Sessions a
 * Backfill Share would Share right now, in one read. A Player with nothing
 * eligible has no count.
 */
export async function countEligibleBackfillEntriesByPlayer(userId: number): Promise<Map<number, number>> {
  return eligibleBackfillShareCounts(await readBackfillEntries({ session: { userId } }, prisma));
}
