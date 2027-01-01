import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { canAnswerBackfillShare, type BackfillShareStatus } from "@/lib/backfillShare";
import { blockedSessionIds } from "@/lib/sharedSessionBlock";

/** Why a user cannot review or answer a Backfill Share. */
export interface BackfillShareAccessFailure {
  ok: false;
  reason: "not_found" | "not_recipient" | "already_answered";
}

/**
 * The Backfill Share with the two users and the Player Link it runs between, if this user
 * can review and answer it now: only its recipient, and only while it is pending.
 */
export async function findAnswerableBackfillShare(backfillShareId: number, userId: number) {
  const backfillShare = await prisma.backfillShare.findUnique({
    where: { id: backfillShareId },
    select: {
      status: true,
      linkId: true,
      senderId: true,
      recipientId: true,
      sender: { select: { username: true } },
      recipient: { select: { username: true } },
      link: { select: { ownerUserId: true, ownerPlayerId: true, linkedPlayerId: true } },
    },
  });
  if (!backfillShare) {
    const failure: BackfillShareAccessFailure = { ok: false, reason: "not_found" };
    return failure;
  }

  const allowed = canAnswerBackfillShare(
    // The column is a plain string that only ever holds a Backfill Share status.
    { status: backfillShare.status as BackfillShareStatus, recipientUserId: backfillShare.recipientId },
    userId,
  );
  if (!allowed.ok) {
    const failure: BackfillShareAccessFailure = allowed;
    return failure;
  }

  return { ok: true as const, backfillShare };
}

/**
 * The Session Invites still pending in a Backfill Share, each with its Session and the
 * recipient's own result in it, and the Sessions among them that cannot become a Shared
 * Session of the recipient's: the ones they already have, and the ones no longer available
 * because the entry is another user's Shared Session. `db` is the transaction to read in when answering.
 */
export async function readPendingBackfillShareInvites(
  backfillShareId: number,
  recipientUserId: number,
  db: Prisma.TransactionClient = prisma,
) {
  // A Session deleted by its owner took its Session Invite with it, so it is not here.
  const pendingInvites = await db.sessionInvite.findMany({
    where: { backfillShareId, status: "PENDING" },
    select: {
      id: true,
      sessionId: true,
      sessionPlayerId: true,
      linkId: true,
      session: { select: { date: true, location: true } },
      // The entry of the sender's Player standing for the recipient: the recipient's result.
      sessionPlayer: { select: { buyIn: true, cashOut: true, profit: true } },
    },
  });

  // The recipient already has the Session, or the entry already is someone's Shared
  // Session (each entry can be only one).
  const alreadyShared = await db.acceptedSession.findMany({
    where: {
      OR: [
        { userId: recipientUserId, sessionId: { in: pendingInvites.map((invite) => invite.sessionId) } },
        { sessionPlayerId: { in: pendingInvites.map((invite) => invite.sessionPlayerId) } },
      ],
    },
    select: { sessionId: true, userId: true },
  });

  return { pendingInvites, ...blockedSessionIds(alreadyShared, recipientUserId) };
}
