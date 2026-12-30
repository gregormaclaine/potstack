import { prisma } from "@/lib/prisma";
import {
  createNotification,
  deleteBackfillShareReceivedNotification,
} from "@/lib/createNotification";
import { computeAndSaveBreakdownStats } from "@/lib/computeBreakdownStats";
import { retryOnConstraintConflict } from "@/lib/constraintConflict";
import {
  answerBackfillShare,
  canAnswerBackfillShare,
  type BackfillShareSelection,
} from "@/lib/backfillShare";

export type RecordBackfillShareAnswerResult =
  | { ok: true; acceptedCount: number; declinedCount: number; totalCount: number }
  | { ok: false; reason: "not_found" | "not_recipient" | "already_answered" | "conflict" };

interface RecordBackfillShareAnswerArgs {
  backfillShareId: number;
  /** The user answering, who must be the recipient. */
  userId: number;
  /** The Session Invites to accept. Every other one in the Backfill Share is declined. */
  selection: BackfillShareSelection;
}

/**
 * Answers a pending Backfill Share, once: the selected Session Invites become Shared
 * Sessions exactly as accepting each alone would, the rest are declined, all in one
 * transaction. Then the recipient's breakdown stats are recomputed once, and each side
 * gets a single Notification for the whole answer in place of one per Session. A Backfill
 * Share with no Session left in it is closed without telling anyone.
 */
export async function recordBackfillShareAnswer({
  backfillShareId,
  userId,
  selection,
}: RecordBackfillShareAnswerArgs): Promise<RecordBackfillShareAnswerResult> {
  const backfillShare = await prisma.backfillShare.findUnique({
    where: { id: backfillShareId },
    select: {
      status: true,
      senderId: true,
      recipientId: true,
      sender: { select: { username: true } },
      recipient: { select: { username: true } },
    },
  });
  if (!backfillShare) return { ok: false, reason: "not_found" };

  const allowed = canAnswerBackfillShare(
    { status: backfillShare.status, recipientUserId: backfillShare.recipientId },
    userId,
  );
  if (!allowed.ok) return allowed;

  // A Session deleted while this runs takes its Session Invite along and fails the Shared
  // Session written for it on a foreign key. The whole answer is then rolled back and run
  // again without that Session.
  const attempt = await retryOnConstraintConflict(() =>
    prisma.$transaction(async (tx) => {
      // Claiming the Backfill Share first makes a second, concurrent answer wait here and
      // then find it already answered.
      const claimed = await tx.backfillShare.updateMany({
        where: { id: backfillShareId, status: "PENDING" },
        data: { status: "ANSWERED" },
      });
      if (claimed.count === 0) return null;

      // A Session deleted by its owner took its Session Invite with it, so it is not here.
      const pendingInvites = await tx.sessionInvite.findMany({
        where: { backfillShareId, status: "PENDING" },
        select: { id: true, sessionId: true, sessionPlayerId: true, linkId: true },
      });
      // Sessions that cannot become a Shared Session here: the recipient already has them, or
      // the entry already is someone's Shared Session (each entry can be only one).
      const alreadyShared = await tx.acceptedSession.findMany({
        where: {
        OR: [
          { userId, sessionId: { in: pendingInvites.map((invite) => invite.sessionId) } },
          { sessionPlayerId: { in: pendingInvites.map((invite) => invite.sessionPlayerId) } },
        ],
      },
        select: { sessionId: true },
      });

      const { accepted, declined, summary } = answerBackfillShare(
        pendingInvites.map((invite) => ({ ...invite, inviteId: invite.id })),
        selection,
        alreadyShared.map((shared) => shared.sessionId),
      );

      if (accepted.length > 0) {
        await tx.acceptedSession.createMany({
          data: accepted.map((invite) => ({
            userId,
            sessionId: invite.sessionId,
            inviteId: invite.inviteId,
            sessionPlayerId: invite.sessionPlayerId,
            linkId: invite.linkId,
          })),
        });
        await tx.sessionInvite.updateMany({
          where: { id: { in: accepted.map((invite) => invite.inviteId) } },
          data: { status: "ACCEPTED" },
        });
      }
      if (declined.length > 0) {
        await tx.sessionInvite.updateMany({
          where: { id: { in: declined.map((invite) => invite.inviteId) } },
          data: { status: "REJECTED" },
        });
      }

      return summary;
    }),
  );
  if (!attempt.ok) return { ok: false, reason: "conflict" };
  const summary = attempt.value;
  if (!summary) return { ok: false, reason: "already_answered" };

  const { acceptedCount, totalCount } = summary;

  // Every Session in it was deleted or lost the Player before the answer: it is closed, but
  // nothing was accepted or declined, so there is nothing to tell the sender. The recipient's
  // Notification stays, and reads as a Backfill Share that no longer exists.
  if (totalCount === 0) return { ok: true, acceptedCount: 0, declinedCount: 0, totalCount: 0 };

  // Awaited, so the stats already hold the new Shared Sessions when the recipient next looks.
  if (acceptedCount > 0) await computeAndSaveBreakdownStats(userId);

  // One Notification each for the whole answer: its Session Invites get none of their own.
  await Promise.all([
    deleteBackfillShareReceivedNotification(backfillShareId, userId),
    createNotification({
      userId,
      causedByUserId: userId,
      backfillShareId,
      data: {
        type: "backfill_share_answered_by_me",
        otherUsername: backfillShare.sender.username,
        acceptedCount,
        totalCount,
      },
    }),
    createNotification({
      userId: backfillShare.senderId,
      causedByUserId: userId,
      backfillShareId,
      data: {
        type: "backfill_share_answered",
        otherUsername: backfillShare.recipient.username,
        acceptedCount,
        totalCount,
      },
    }),
  ]);

  return { ok: true, acceptedCount, declinedCount: totalCount - acceptedCount, totalCount };
}
