import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { createNotification } from "@/lib/createNotification";
import { captureEvent } from "@/lib/posthog";
import { retryOnConstraintConflict } from "@/lib/constraintConflict";
import {
  backfillShareParties,
  eligibleBackfillShareCounts,
  eligibleForBackfillShare,
  type BackfillShareEntry,
  type BackfillShareStartedFrom,
} from "@/lib/backfillShare";

type Db = Prisma.TransactionClient;

/**
 * Every entry of one of the user's Players in the user's Owned Sessions that a
 * Backfill Share would Share right now. Its length is the count the UI offers.
 */
export async function findEligibleBackfillEntries(
  userId: number,
  playerId: number,
  db: Db = prisma,
): Promise<BackfillShareEntry[]> {
  const entries = await db.sessionPlayer.findMany({
    where: { playerId, session: { userId } },
    select: {
      id: true,
      sessionId: true,
      buyIn: true,
      cashOut: true,
      invite: { select: { status: true } },
      acceptedSession: { select: { id: true } },
    },
  });

  return eligibleForBackfillShare(
    entries.map((entry) => ({
      sessionId: entry.sessionId,
      sessionPlayerId: entry.id,
      buyIn: entry.buyIn,
      cashOut: entry.cashOut,
      inviteStatus: entry.invite?.status ?? null,
      hasSharedSession: entry.acceptedSession !== null,
    })),
  );
}

/**
 * For every one of the user's Players, how many of the user's Owned Sessions a
 * Backfill Share would Share right now, in one read. A Player with nothing
 * eligible has no count.
 */
export async function countEligibleBackfillEntriesByPlayer(
  userId: number,
  db: Db = prisma,
): Promise<Map<number, number>> {
  const entries = await db.sessionPlayer.findMany({
    where: { session: { userId } },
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

  return eligibleBackfillShareCounts(
    entries.map((entry) => ({
      sessionId: entry.sessionId,
      sessionPlayerId: entry.id,
      playerId: entry.playerId,
      buyIn: entry.buyIn,
      cashOut: entry.cashOut,
      inviteStatus: entry.invite?.status ?? null,
      hasSharedSession: entry.acceptedSession !== null,
    })),
  );
}

export type CreateBackfillShareResult =
  | { ok: true; backfillShareId: number; sessionCount: number }
  | { ok: false; reason: "link_not_found" | "link_not_accepted" | "not_a_party" | "nothing_eligible" | "conflict" };

interface CreateBackfillShareArgs {
  linkId: number;
  /** Whose Owned Sessions are Shared. Either side of the Player Link. */
  senderUserId: number;
  startedFrom: BackfillShareStartedFrom;
}

/**
 * Creates a Backfill Share through an accepted Player Link from whatever is
 * eligible now: one Session Invite per eligible Session, then a single
 * Notification (and Push) to the recipient and the tracking event. Creates
 * nothing and tells nobody when nothing is eligible.
 */
export async function createBackfillShare({
  linkId,
  senderUserId,
  startedFrom,
}: CreateBackfillShareArgs): Promise<CreateBackfillShareResult> {
  const [link, sender] = await Promise.all([
    prisma.playerLink.findUnique({
      where: { id: linkId },
      select: {
        status: true,
        ownerUserId: true,
        ownerPlayerId: true,
        linkedUserId: true,
        linkedPlayerId: true,
      },
    }),
    prisma.user.findUnique({ where: { id: senderUserId }, select: { username: true } }),
  ]);
  if (!link || !sender) return { ok: false, reason: "link_not_found" };

  const parties = backfillShareParties(link, senderUserId);
  if (!parties.ok) return parties;
  const { senderPlayerId, recipientUserId } = parties;

  // Eligibility is read inside the transaction that writes the Session Invites. A request
  // racing this one (another Backfill Share, a manual Share, a Session edit or delete) can
  // take an entry in between: the unique Session Invite per entry then fails the whole
  // write, which is run again from what is eligible by then.
  const attempt = await retryOnConstraintConflict(() =>
    prisma.$transaction(async (tx) => {
      const eligible = await findEligibleBackfillEntries(senderUserId, senderPlayerId, tx);
      if (eligible.length === 0) return null;

      const backfillShare = await tx.backfillShare.create({
        data: { linkId, senderId: senderUserId, recipientId: recipientUserId },
        select: { id: true },
      });
      await tx.sessionInvite.createMany({
        data: eligible.map((entry) => ({
          sessionId: entry.sessionId,
          sessionPlayerId: entry.sessionPlayerId,
          linkId,
          inviteeId: recipientUserId,
          backfillShareId: backfillShare.id,
        })),
      });
      return { backfillShareId: backfillShare.id, sessionCount: eligible.length };
    }),
  );
  if (!attempt.ok) return { ok: false, reason: "conflict" };
  const created = attempt.value;
  if (!created) return { ok: false, reason: "nothing_eligible" };

  // One Notification for the whole Backfill Share: its Session Invites get none of their own.
  await createNotification({
    userId: recipientUserId,
    causedByUserId: senderUserId,
    backfillShareId: created.backfillShareId,
    data: {
      type: "backfill_share_received",
      senderUsername: sender.username,
      sessionCount: created.sessionCount,
    },
  });

  // Tracked as the sender, who is not always the user making the request.
  captureEvent(sender.username, "backfill share created", {
    link_id: linkId,
    backfill_share_id: created.backfillShareId,
    session_count: created.sessionCount,
    started_from: startedFrom,
  });

  return { ok: true, ...created };
}
