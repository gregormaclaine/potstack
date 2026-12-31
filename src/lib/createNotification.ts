import { prisma } from "@/lib/prisma";
import { decidePush } from "@/lib/pushDecision";
import { sendPush } from "@/lib/sendPush";
import type { NotificationData, NotificationType } from "@/types";

interface NotificationBase {
  /** The recipient. */
  userId: number;
  /** The user whose action caused this Notification, who may be the recipient. */
  causedByUserId: number;
  data: NotificationData;
  /** Only for backfilling a past Notification, which is never pushed. */
  createdAt?: Date;
}

interface WithLink     { linkId: number }
interface WithInvite   { inviteId: number }
interface WithSession  { sessionId: number }
interface WithBackfillShare { backfillShareId: number }

type CreateNotificationArgs = NotificationBase &
  Partial<WithLink & WithInvite & WithSession & WithBackfillShare>;

/** Adds a Notification to the recipient's feed and, if they didn't cause it, pushes it to them. */
export async function createNotification(args: CreateNotificationArgs): Promise<void> {
  const type: NotificationType = args.data.type;
  const notification = await prisma.notification.create({
    data: {
      userId:    args.userId,
      type,
      data:      args.data as object,
      linkId:    args.linkId   ?? null,
      inviteId:  args.inviteId ?? null,
      sessionId: args.sessionId ?? null,
      backfillShareId: args.backfillShareId ?? null,
      ...(args.createdAt ? { createdAt: args.createdAt } : {}),
    },
    select: { id: true },
  });

  // The Notification is in the feed by now, so a Push problem must not fail the caller.
  try {
    const message = decidePush({
      recipientUserId: args.userId,
      causedByUserId: args.causedByUserId,
      data: args.data,
      backfilled: args.createdAt !== undefined,
    });
    if (message) {
      // Not awaited: the action that caused this shouldn't wait for a push service.
      void sendPush({
        recipientUserId: args.userId,
        notificationId: notification.id,
        tag: getPushTag(notification.id, args),
        message,
      });
    }
  } catch (error) {
    console.error(`Failed to decide the Push for Notification ${notification.id}`, error);
  }
}

/**
 * A Push replaces an earlier one with the same tag. Sharing a Session again
 * sends a new Notification, so invites are tagged by Session to not stack up.
 */
function getPushTag(notificationId: number, { data, sessionId }: CreateNotificationArgs): string {
  return data.type === "session_invite_received" && sessionId !== undefined
    ? `session-invite-${sessionId}`
    : `notification-${notificationId}`;
}

/** Delete all link_request_received notifications for a given linkId and userId. */
export async function deleteLinkRequestReceivedNotification(
  linkId: number,
  userId: number,
): Promise<void> {
  await prisma.notification.deleteMany({
    where: { type: "link_request_received", linkId, userId },
  });
}

/** Delete all session_invite_received notifications for a given inviteId and userId. */
export async function deleteSessionInviteReceivedNotification(
  inviteId: number,
  userId: number,
): Promise<void> {
  await prisma.notification.deleteMany({
    where: { type: "session_invite_received", inviteId, userId },
  });
}

/** Delete all backfill_share_received notifications for a given backfillShareId and userId. */
export async function deleteBackfillShareReceivedNotification(
  backfillShareId: number,
  userId: number,
): Promise<void> {
  await prisma.notification.deleteMany({
    where: { type: "backfill_share_received", backfillShareId, userId },
  });
}
