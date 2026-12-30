import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import PageWrapper from '@/components/layout/PageWrapper';
import SessionsView from '@/components/sessions/SessionsView';
import { listSessions, parseSessionCriteria, type SessionQueryParams } from '@/lib/session-filtering';
import { fetchAllForUser } from '@/lib/unified-session';
import type { PokerEvent } from '@/types';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<SessionQueryParams>;
}

export default async function SessionsPage({ searchParams }: PageProps) {
  const userSession = await auth();
  const userId = Number(userSession!.user!.id);

  const criteria = parseSessionCriteria(await searchParams);

  const [allSessions, rawEvents, pendingInviteCount] = await Promise.all([
    fetchAllForUser(userId),
    prisma.event.findMany({ where: { userId }, orderBy: { startDate: 'desc' } }),
    prisma.sessionInvite.count({ where: { inviteeId: userId, status: 'PENDING' } }),
  ]);

  const { sessions, totalCount, page, totalPages } = listSessions(allSessions, criteria);

  const events: PokerEvent[] = rawEvents.map(e => ({
    id: e.id,
    name: e.name,
    startDate: e.startDate.toISOString(),
    endDate: e.endDate.toISOString(),
    color: e.color,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  }));

  return (
    <PageWrapper>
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
        sessions={sessions}
        initialEvents={events}
        totalCount={totalCount}
        page={page}
        totalPages={totalPages}
      />
    </PageWrapper>
  );
}
