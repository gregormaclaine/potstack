import { prisma } from '@/lib/prisma';
import { findAdjacentSessions, type SessionOrderKey } from '@/lib/session-order';

export type SessionStub = {
  id: number;
  source: 'owned' | 'accepted';
  url: string;
};

async function fetchAllStubs(userId: number): Promise<SessionOrderKey[]> {
  const [owned, accepted] = await Promise.all([
    prisma.session.findMany({
      where: { userId },
      select: { id: true, date: true, createdAt: true },
    }),
    prisma.acceptedSession.findMany({
      where: { userId },
      select: { id: true, createdAt: true, session: { select: { date: true } } },
    }),
  ]);

  return [
    ...owned.map(s => ({ id: s.id, source: 'owned' as const, date: s.date, createdAt: s.createdAt })),
    ...accepted.map(a => ({ id: a.id, source: 'accepted' as const, date: a.session.date, createdAt: a.createdAt })),
  ];
}

function toStub(key: SessionOrderKey | null): SessionStub | null {
  if (!key) return null;
  return {
    id: key.id,
    source: key.source,
    url: key.source === 'owned' ? `/sessions/${key.id}` : `/accepted-sessions/${key.id}`,
  };
}

/** The sessions before and after the given one across the user's Owned and Shared Sessions together. */
export async function fetchAdjacentSessions(
  currentId: number,
  currentSource: 'owned' | 'accepted',
  userId: number,
): Promise<{ prev: SessionStub | null; next: SessionStub | null }> {
  const { prev, next } = findAdjacentSessions(await fetchAllStubs(userId), currentId, currentSource);
  return { prev: toStub(prev), next: toStub(next) };
}
