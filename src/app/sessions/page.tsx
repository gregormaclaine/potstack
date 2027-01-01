import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import PageWrapper from '@/components/layout/PageWrapper';
import UnmatchedPlayersPrompt from '@/components/matches/UnmatchedPlayersPrompt';
import SessionsView from '@/components/sessions/SessionsView';
import { listSessions, parseSessionCriteria, type SessionQueryParams } from '@/lib/session-filtering';
import { fetchAllForUser } from '@/lib/unified-session';
import type { PokerEvent } from '@/types';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<
    SessionQueryParams & {
      /** The Player Link of a Backfill Share just accepted, whose Players may need Matching. */
      matchLink?: string | string[];
    }
  >;
}

export default async function SessionsPage({ searchParams }: PageProps) {
  const userSession = await auth();
  const userId = Number(userSession!.user!.id);

  const [params, allSessions, rawEvents, players, playerGroups, pendingInviteCount] = await Promise.all([
    searchParams,
    fetchAllForUser(userId),
    prisma.event.findMany({ where: { userId }, orderBy: { startDate: 'desc' } }),
    prisma.player.findMany({ where: { userId }, select: { id: true, name: true } }),
    prisma.playerGroup.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, color: true },
    }),
    prisma.sessionInvite.count({ where: { inviteeId: userId, status: 'PENDING' } }),
  ]);

  const events: PokerEvent[] = rawEvents.map(e => ({
    id: e.id,
    name: e.name,
    startDate: e.startDate.toISOString(),
    endDate: e.endDate.toISOString(),
    color: e.color,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  }));

  const criteria = parseSessionCriteria(params, { events, players, playerGroups });
  const result = listSessions(allSessions, criteria, events);

  const { matchLink } = params;
  const matchLinkId = typeof matchLink === 'string' && /^\d{1,9}$/.test(matchLink) ? Number(matchLink) : null;

  return (
    <PageWrapper>
      <UnmatchedPlayersPrompt linkId={matchLinkId} userId={userId} />
      {pendingInviteCount > 0 && (
        <Link
          href='/notifications'
          className='mb-5 flex items-center justify-between gap-3 rounded-lg border border-emerald-700/50 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-300 transition-colors hover:bg-emerald-950/60'
        >
          <span>
            <span className='font-semibold'>
              {pendingInviteCount} session {pendingInviteCount === 1 ? 'invite' : 'invites'}
            </span>{' '}
            waiting for your approval
          </span>
          <span className='text-emerald-500'>View →</span>
        </Link>
      )}
      <SessionsView
        criteria={criteria}
        result={result}
        initialEvents={events}
        players={players}
        playerGroups={playerGroups}
      />
    </PageWrapper>
  );
}
