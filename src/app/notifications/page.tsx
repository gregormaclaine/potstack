import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import PageWrapper from "@/components/layout/PageWrapper";
import NotificationsFeed from "@/components/invites/NotificationsFeed";
import PushCard from "@/components/invites/PushCard";
import { countEligibleBackfillEntriesByPlayer } from "@/lib/backfillShareEligibility";
import type { BackfillShareStatus, SessionInviteStatus } from "@/lib/backfillShare";
import type { NotificationRow, NotificationData, NotificationType } from "@/types";

export const dynamic = "force-dynamic";

export default async function InvitesPage() {
  const session = await auth();
  const userId = Number(session!.user!.id);

  const [rawNotifications, players] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      include: {
        link:   { select: { status: true } },
        invite: { select: { status: true } },
        backfillShare: { select: { status: true, _count: { select: { sessionInvites: true } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.player.findMany({
      where: { userId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    ...(session!.isImpersonating
      ? []
      : [prisma.notification.updateMany({
          where: { userId, read: false },
          data: { read: true },
        })]),
  ]);

  // A pending link request's accept card offers a Backfill Share for whichever Player
  // is picked, so it needs the eligible count of every Player the user could pick.
  const hasPendingLinkRequest = rawNotifications.some(
    (n) => n.type === "link_request_received" && n.link?.status === "PENDING",
  );
  const eligibleCounts = hasPendingLinkRequest
    ? await countEligibleBackfillEntriesByPlayer(userId)
    : new Map<number, number>();
  const myPlayers = players.map((player) => ({
    ...player,
    backfillEligibleCount: eligibleCounts.get(player.id) ?? 0,
  }));

  const notifications: NotificationRow[] = rawNotifications.map((n) => ({
    id: n.id,
    type: n.type as NotificationType,
    read: n.read,
    createdAt: n.createdAt.toISOString(),
    data: n.data as NotificationData,
    sessionId: n.sessionId,
    linkId:    n.linkId,
    inviteId:  n.inviteId,
    backfillShareId: n.backfillShareId,
    link:   n.link   ? { status: n.link.status }   : null,
    invite: n.invite ? { status: n.invite.status as SessionInviteStatus } : null,
    backfillShare: n.backfillShare
      ? { status: n.backfillShare.status as BackfillShareStatus, sessionCount: n.backfillShare._count.sessionInvites }
      : null,
  }));

  return (
    <PageWrapper>
      <h1 className="mb-6 text-2xl font-bold text-zinc-100">Notifications</h1>
      <PushCard />
      <NotificationsFeed notifications={notifications} myPlayers={myPlayers} isAdmin={(session!.user!.isAdmin ?? false) || (session!.isImpersonating ?? false)} />
    </PageWrapper>
  );
}
