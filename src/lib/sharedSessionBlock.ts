/**
 * Why a Session Invite cannot become a Shared Session: decisions over plain data, with no database.
 *
 * A Shared Session outlives its Player Link, so after a link is deleted and the Player linked
 * again, an entry can already be a Shared Session, the user's own or another user's.
 */

/**
 * `already_yours`: the user has the Session as a Shared Session, so it cannot become one twice.
 * `no_longer_available`: the entry is another user's Shared Session, and each entry can be only one.
 */
export type SharedSessionBlock = 'already_yours' | 'no_longer_available';

/**
 * What stands in the way of the user accepting a Session Invite, given the Shared Sessions found
 * for it: the user's own of the same Session, and anyone's of the same entry. Null when nothing does.
 */
export function sharedSessionBlock(existing: { userId: number }[], userId: number): SharedSessionBlock | null {
  if (existing.some(shared => shared.userId === userId)) return 'already_yours';
  return existing.length > 0 ? 'no_longer_available' : null;
}

/** The same decision over many Sessions at once: which the user already has, and which are no longer available. */
export function blockedSessionIds(
  existing: { sessionId: number; userId: number }[],
  userId: number,
): { alreadySharedSessionIds: number[]; noLongerAvailableSessionIds: number[] } {
  const bySession = new Map<number, { userId: number }[]>();
  for (const shared of existing) {
    bySession.set(shared.sessionId, [...(bySession.get(shared.sessionId) ?? []), shared]);
  }

  const alreadySharedSessionIds: number[] = [];
  const noLongerAvailableSessionIds: number[] = [];
  for (const [sessionId, shared] of bySession) {
    const block = sharedSessionBlock(shared, userId);
    if (block === 'already_yours') alreadySharedSessionIds.push(sessionId);
    else if (block === 'no_longer_available') noLongerAvailableSessionIds.push(sessionId);
  }
  return { alreadySharedSessionIds, noLongerAvailableSessionIds };
}
