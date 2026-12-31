import { prisma } from "@/lib/prisma";
import {
  backfillShareReviewList,
  type BackfillShareReviewRow,
} from "@/lib/backfillShare";
import {
  findAnswerableBackfillShare,
  readPendingBackfillShareInvites,
  type BackfillShareAccessFailure,
} from "@/lib/pendingBackfillShare";

export type LoadBackfillShareReviewResult =
  | { ok: true; rows: BackfillShareReviewRow[] }
  | BackfillShareAccessFailure;

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(time: number): Date {
  return new Date(Math.floor(time / DAY_MS) * DAY_MS);
}

/**
 * The review list of a pending Backfill Share, for its recipient only: the Sessions
 * still in it, each with the recipient's own result, whether it is flagged as a likely
 * duplicate, and the tick it starts with.
 */
export async function loadBackfillShareReview(
  backfillShareId: number,
  userId: number,
): Promise<LoadBackfillShareReviewResult> {
  const found = await findAnswerableBackfillShare(backfillShareId, userId);
  if (!found.ok) return found;

  const { pendingInvites, alreadySharedSessionIds, noLongerAvailableSessionIds } =
    await readPendingBackfillShareInvites(backfillShareId, userId);

  // The recipient's Player standing for the sender is their own side of the Player Link.
  const { link } = found.backfillShare;
  const playerForSenderId = link.ownerUserId === userId ? link.ownerPlayerId : link.linkedPlayerId;

  // The recipient's Owned Sessions over the days the Backfill Share spans, to flag likely
  // duplicates by. Session dates are calendar days held as midnight UTC. Their Shared
  // Sessions are deliberately not read: only an Owned Session can flag.
  const times = pendingInvites.map((invite) => invite.session.date.getTime());
  const ownedSessions =
    playerForSenderId === null || times.length === 0
      ? []
      : await prisma.session.findMany({
          where: {
            userId,
            date: { gte: startOfUtcDay(Math.min(...times)), lt: startOfUtcDay(Math.max(...times) + DAY_MS) },
          },
          select: { date: true, players: { select: { playerId: true } } },
        });

  const rows = backfillShareReviewList(
    pendingInvites.map((invite) => ({
      inviteId: invite.id,
      sessionId: invite.sessionId,
      date: invite.session.date,
      location: invite.session.location,
      buyIn: invite.sessionPlayer.buyIn,
      cashOut: invite.sessionPlayer.cashOut,
      profit: invite.sessionPlayer.profit,
    })),
    alreadySharedSessionIds,
    {
      playerForSenderId,
      ownedSessions: ownedSessions.map((owned) => ({
        date: owned.date,
        playerIds: owned.players.map((player) => player.playerId),
      })),
    },
    noLongerAvailableSessionIds,
  );

  return { ok: true, rows };
}
