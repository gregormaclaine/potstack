/** What it takes to place a session in the user's one combined list of Owned and Shared Sessions. */
export type SessionOrderKey = {
  id: number;
  source: 'owned' | 'accepted';
  date: Date | string;
  createdAt: Date | string;
};

function time(value: Date | string): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

/**
 * Oldest first. Owned and Shared Sessions have separate id sequences and can tie on both date and
 * createdAt (a Backfill Share accepts many at once), so source and id settle what the dates leave equal.
 */
export function compareSessionsOldestFirst(a: SessionOrderKey, b: SessionOrderKey): number {
  return (
    time(a.date) - time(b.date) ||
    time(a.createdAt) - time(b.createdAt) ||
    (a.source === b.source ? 0 : a.source === 'owned' ? -1 : 1) ||
    a.id - b.id
  );
}

/** The sessions on either side of the given one in oldest-first order. An id only identifies a session together with its source. */
export function findAdjacentSessions<T extends SessionOrderKey>(
  sessions: readonly T[],
  currentId: number,
  currentSource: 'owned' | 'accepted',
): { prev: T | null; next: T | null } {
  const ordered = [...sessions].sort(compareSessionsOldestFirst);
  const index = ordered.findIndex(s => s.id === currentId && s.source === currentSource);
  if (index === -1) return { prev: null, next: null };
  return { prev: ordered[index - 1] ?? null, next: ordered[index + 1] ?? null };
}
