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

/**
 * The review list of a pending Backfill Share, for its recipient only: the Sessions
 * still in it, each with the recipient's own result and the tick it starts with.
 */
export async function loadBackfillShareReview(
  backfillShareId: number,
  userId: number,
): Promise<LoadBackfillShareReviewResult> {
  const backfillShare = await prisma.backfillShare.findUnique({
    where: { id: backfillShareId },
    select: { status: true, recipientId: true },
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
      session: { select: { date: true, location: true } },
      // The entry of the sender's Player standing for the recipient: the recipient's result.
      sessionPlayer: { select: { buyIn: true, cashOut: true, profit: true } },
    },
  });
  const alreadyShared = await prisma.acceptedSession.findMany({
    where: { userId, sessionId: { in: pendingInvites.map((invite) => invite.sessionId) } },
    select: { sessionId: true },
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
  );

  return { ok: true, rows };
}
