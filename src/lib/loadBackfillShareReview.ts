import { prisma } from "@/lib/prisma";
import {
  backfillShareReviewList,
  canAnswerBackfillShare,
  type BackfillShareReviewRow,
  type BackfillShareReviewSession,
} from "@/lib/backfillShare";

export type LoadBackfillShareReviewResult =
  | { ok: true; rows: BackfillShareReviewRow<BackfillShareReviewSession>[] }
  | { ok: false; reason: "not_found" | "not_recipient" | "already_answered" };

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
  const backfillShare = await prisma.backfillShare.findUnique({
    where: { id: backfillShareId },
    select: {
      status: true,
      recipientId: true,
      link: { select: { ownerUserId: true, ownerPlayerId: true, linkedPlayerId: true } },
    },
  });
  if (!backfillShare) return { ok: false, reason: "not_found" };

  const allowed = canAnswerBackfillShare(
    { status: backfillShare.status, recipientUserId: backfillShare.recipientId },
    userId,
  );
  if (!allowed.ok) return allowed;

  // A Session deleted by its owner took its Session Invite with it, so it is not here.
  const pendingInvites = await prisma.sessionInvite.findMany({
    where: { backfillShareId, status: "PENDING" },
    select: {
      id: true,
      sessionId: true,
      sessionPlayerId: true,
      session: { select: { date: true, location: true } },
      // The entry of the sender's Player standing for the recipient: the recipient's result.
      sessionPlayer: { select: { buyIn: true, cashOut: true, profit: true } },
    },
  });
  // Sessions that cannot become a Shared Session here: the recipient already has them, or
  // the entry already is someone's Shared Session (each entry can be only one).
  const alreadyShared = await prisma.acceptedSession.findMany({
    where: {
      OR: [
        { userId, sessionId: { in: pendingInvites.map((invite) => invite.sessionId) } },
        { sessionPlayerId: { in: pendingInvites.map((invite) => invite.sessionPlayerId) } },
      ],
    },
    select: { sessionId: true },
  });

  // The recipient's Player standing for the sender is their own side of the Player Link.
  const { link } = backfillShare;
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
    alreadyShared.map((shared) => shared.sessionId),
    {
      playerForSenderId,
      ownedSessions: ownedSessions.map((owned) => ({
        date: owned.date,
        playerIds: owned.players.map((player) => player.playerId),
      })),
    },
  );

  return { ok: true, rows };
}
