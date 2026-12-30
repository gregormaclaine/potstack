/**
 * The rules of a Backfill Share: decisions over plain data, with no database.
 *
 * Not to be confused with a "backfilled" Notification, which is one written
 * with a past timestamp and has nothing to do with a Backfill Share.
 */

/** One of the linked Player's entries in one of the sender's Owned Sessions. */
export interface BackfillShareEntry {
  sessionId: number;
  sessionPlayerId: number;
  buyIn: number | null;
  cashOut: number | null;
  /** The status of the entry's Session Invite, or null if it never had one. */
  inviteStatus: string | null;
}

/** The entries a Backfill Share would Share right now. */
export function eligibleForBackfillShare<T extends BackfillShareEntry>(entries: T[]): T[] {
  return entries.filter(
    entry => entry.buyIn !== null && entry.cashOut !== null && entry.inviteStatus === null,
  );
}

/**
 * How many Sessions a Backfill Share would Share right now for each Player among
 * the entries. A Player with nothing eligible has no count.
 */
export function eligibleBackfillShareCounts(
  entries: (BackfillShareEntry & { playerId: number })[],
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const entry of eligibleForBackfillShare(entries)) {
    counts.set(entry.playerId, (counts.get(entry.playerId) ?? 0) + 1);
  }
  return counts;
}

/** Where a Backfill Share was started, recorded with the event that tracks its creation. */
export type BackfillShareStartedFrom = 'accepted_link' | 'link_request' | 'link_accept';

/** The parts of a Player Link that decide who can send a Backfill Share through it. */
export interface BackfillShareLink {
  status: string;
  ownerUserId: number;
  ownerPlayerId: number;
  linkedUserId: number;
  linkedPlayerId: number | null;
}

export type BackfillShareParties =
  | { ok: true; senderPlayerId: number; recipientUserId: number }
  | { ok: false; reason: 'link_not_accepted' | 'not_a_party' };

/**
 * Who a Backfill Share from this user through this Player Link would go to, and
 * which of the sender's Players stands for them. Either side of the link can send.
 */
export function backfillShareParties(link: BackfillShareLink, senderUserId: number): BackfillShareParties {
  const isOwner = link.ownerUserId === senderUserId;
  if (!isOwner && link.linkedUserId !== senderUserId) return { ok: false, reason: 'not_a_party' };
  if (link.status !== 'ACCEPTED' || link.linkedPlayerId === null) {
    return { ok: false, reason: 'link_not_accepted' };
  }

  return isOwner
    ? { ok: true, senderPlayerId: link.ownerPlayerId, recipientUserId: link.linkedUserId }
    : { ok: true, senderPlayerId: link.linkedPlayerId, recipientUserId: link.ownerUserId };
}

/** A Backfill Share to create once a Player Link has been accepted. */
export interface BackfillShareOnLinkAccept {
  /** Whose Owned Sessions are Shared. */
  senderUserId: number;
  startedFrom: BackfillShareStartedFrom;
}

/** The parts of a Player Link that decide which Backfill Shares its acceptance starts. */
export interface AcceptedLinkChoices {
  ownerUserId: number;
  linkedUserId: number;
  /** The requester's choice, stored on the Player Link when they asked for it. */
  backfillShareOnAccept: boolean;
}

/**
 * The Backfill Shares that accepting this Player Link starts: the requester's if
 * they chose one when asking, and the acceptor's if they chose one on accepting.
 * The two are independent, and each is still subject to something being eligible
 * at that moment.
 */
export function backfillSharesOnLinkAccept(
  link: AcceptedLinkChoices,
  acceptorBackfillShare: boolean,
): BackfillShareOnLinkAccept[] {
  const shares: BackfillShareOnLinkAccept[] = [];
  if (link.backfillShareOnAccept) {
    shares.push({ senderUserId: link.ownerUserId, startedFrom: 'link_request' });
  }
  if (acceptorBackfillShare) {
    shares.push({ senderUserId: link.linkedUserId, startedFrom: 'link_accept' });
  }
  return shares;
}
