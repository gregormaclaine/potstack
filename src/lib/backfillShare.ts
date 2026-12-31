/**
 * The rules of a Backfill Share: decisions over plain data, with no database.
 *
 * Not to be confused with a "backfilled" Notification, which is one written
 * with a past timestamp and has nothing to do with a Backfill Share.
 */

/** Where a Session Invite stands. The database column is a plain string. */
export type SessionInviteStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

/** Where a Backfill Share stands: answered exactly once. The database column is a plain string. */
export type BackfillShareStatus = 'PENDING' | 'ANSWERED';

/** One of the linked Player's entries in one of the sender's Owned Sessions. */
export interface BackfillShareEntry {
  sessionId: number;
  sessionPlayerId: number;
  buyIn: number | null;
  cashOut: number | null;
  /** The status of the entry's Session Invite, or null if it never had one. */
  inviteStatus: SessionInviteStatus | null;
  /**
   * Whether someone already has this entry as a Shared Session. A Shared Session outlives
   * its Player Link while its Session Invite is deleted with the link, so an entry can
   * have one with no Session Invite left.
   */
  hasSharedSession: boolean;
}

/**
 * The entries a Backfill Share would Share right now: the ones with a recorded result
 * that were never Shared, so with no Session Invite and no Shared Session.
 */
export function eligibleForBackfillShare<T extends BackfillShareEntry>(entries: T[]): T[] {
  return entries.filter(
    entry =>
      entry.buyIn !== null &&
      entry.cashOut !== null &&
      entry.inviteStatus === null &&
      !entry.hasSharedSession,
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

/** A pending Session Invite inside a Backfill Share. */
export interface BackfillShareInvite {
  inviteId: number;
  sessionId: number;
}

/** The Session Invites the recipient chose to accept: all of them, or the ones named. */
export type BackfillShareSelection = 'all' | number[];

export interface BackfillShareAnswer {
  accepted: BackfillShareInvite[];
  declined: BackfillShareInvite[];
  summary: { acceptedCount: number; totalCount: number };
}

/**
 * Turns the recipient's selection into the Session Invites to accept and to decline.
 * Everything not selected is declined. Only the Session Invites still pending count:
 * one whose Session was deleted is gone, and a selection naming it is ignored.
 *
 * A Session that cannot become a Shared Session of the recipient's is declined whatever
 * the selection says: one they already have (through another Player Link), or one whose
 * entry is another user's Shared Session.
 */
export function answerBackfillShare(
  pendingInvites: BackfillShareInvite[],
  selection: BackfillShareSelection,
  blockedSessionIds: Iterable<number> = [],
): BackfillShareAnswer {
  const selected = selection === 'all' ? null : new Set(selection);
  const alreadyShared = new Set(blockedSessionIds);

  const accepted: BackfillShareInvite[] = [];
  const declined: BackfillShareInvite[] = [];
  for (const invite of pendingInvites) {
    const isSelected = selected === null || selected.has(invite.inviteId);
    (isSelected && !alreadyShared.has(invite.sessionId) ? accepted : declined).push(invite);
  }

  return {
    accepted,
    declined,
    summary: { acceptedCount: accepted.length, totalCount: pendingInvites.length },
  };
}

/** A pending Session Invite inside a Backfill Share, with what its recipient reviews it by. */
export interface BackfillShareReviewSession extends BackfillShareInvite {
  date: Date;
  location: string | null;
  /** The recipient's own result in the Session. */
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
}

/** A row of a Backfill Share's review list. */
export type BackfillShareReviewRow = BackfillShareReviewSession & {
  /** Whether the row starts ticked, so that answering with the defaults accepts it. */
  ticked: boolean;
  /**
   * The recipient already has this Session as a Shared Session (through another Player
   * Link), so it cannot be accepted here and is declined whatever the selection says.
   */
  alreadyShared: boolean;
  /**
   * The entry is already another user's Shared Session (from before a Player Link was
   * deleted), so it cannot be accepted here either and is declined whatever the selection says.
   */
  noLongerAvailable: boolean;
  /**
   * The recipient probably recorded this Session themselves: they have an Owned Session
   * on the same date that includes their Player standing for the sender. Advisory only:
   * the row starts unticked, and the recipient can tick it and accept it.
   */
  likelyDuplicate: boolean;
};

/** What the recipient of a Backfill Share already has, to flag its likely duplicates by. */
export interface BackfillShareRecipient {
  /** The recipient's Player standing for the sender, or null if the Player Link no longer has one. */
  playerForSenderId: number | null;
  /** The recipient's Owned Sessions, each with the Players in it. Never their Shared Sessions. */
  ownedSessions: { date: Date; playerIds: number[] }[];
}

/** Session dates are calendar days held as midnight UTC, so two on the same day share this `YYYY-MM-DD`. */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The review list of a pending Backfill Share: one row per Session Invite still pending,
 * each carrying the tick it starts with, most recent first. A Session deleted by its owner took its Session
 * Invite with it, so it has no row.
 *
 * A Session is flagged as a likely duplicate when the recipient has an Owned Session on the
 * same date that includes their Player standing for the sender. Only Owned Sessions are
 * looked at: a Shared Session of the recipient's never flags anything.
 *
 * A Session that cannot be accepted starts unticked: one the recipient already has as a Shared
 * Session, or one whose entry is another user's and so is no longer available.
 */
export function backfillShareReviewList(
  pendingInvites: BackfillShareReviewSession[],
  alreadySharedSessionIds: Iterable<number> = [],
  recipient: BackfillShareRecipient = { playerForSenderId: null, ownedSessions: [] },
  noLongerAvailableSessionIds: Iterable<number> = [],
): BackfillShareReviewRow[] {
  const alreadyShared = new Set(alreadySharedSessionIds);
  const unavailable = new Set(noLongerAvailableSessionIds);
  const { playerForSenderId } = recipient;
  const daysWithSender = new Set(
    playerForSenderId === null
      ? []
      : recipient.ownedSessions
          .filter(session => session.playerIds.includes(playerForSenderId))
          .map(session => dayOf(session.date)),
  );

  return pendingInvites
    .map(invite => {
      const isAlreadyShared = alreadyShared.has(invite.sessionId);
      const noLongerAvailable = !isAlreadyShared && unavailable.has(invite.sessionId);
      const likelyDuplicate = daysWithSender.has(dayOf(invite.date));
      return {
        ...invite,
        ticked: !isAlreadyShared && !noLongerAvailable && !likelyDuplicate,
        alreadyShared: isAlreadyShared,
        noLongerAvailable,
        likelyDuplicate,
      };
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * Whether the recipient must see the review list before accepting: true when a Session in
 * it is flagged as a likely duplicate, so that accepting everything in one action never
 * takes in a flagged Session unseen.
 */
export function backfillShareNeedsReview(rows: { likelyDuplicate: boolean }[]): boolean {
  return rows.some(row => row.likelyDuplicate);
}

/**
 * Whether a Backfill Share no longer exists for its recipient: it was deleted with its
 * Player Link, or it holds no Session any more because each one was deleted or lost the
 * Player. There is then nothing to accept or decline.
 */
export function backfillShareIsGone(backfillShare: { sessionCount: number } | null): boolean {
  return backfillShare === null || backfillShare.sessionCount === 0;
}

export type CanAnswerBackfillShare =
  | { ok: true }
  | { ok: false; reason: 'not_recipient' | 'already_answered' };

/** Whether this user can answer this Backfill Share: only its recipient, and only once. */
export function canAnswerBackfillShare(
  backfillShare: { status: BackfillShareStatus; recipientUserId: number },
  userId: number,
): CanAnswerBackfillShare {
  if (backfillShare.recipientUserId !== userId) return { ok: false, reason: 'not_recipient' };
  if (backfillShare.status !== 'PENDING') return { ok: false, reason: 'already_answered' };
  return { ok: true };
}

/** How many Sessions a Backfill Share holds, as every screen and Push words it: "3 past sessions". */
export function countPastSessions(count: number): string {
  return `${count} past ${count === 1 ? 'session' : 'sessions'}`;
}

/**
 * How much of a Backfill Share was accepted, worded to follow "accepted": "9 of the 12
 * past sessions". Never mentions money, so it is safe in a Push.
 */
export function describeAcceptedOfBackfillShare(acceptedCount: number, totalCount: number): string {
  const sessions = countPastSessions(totalCount);
  if (acceptedCount === 0) return `none of the ${sessions}`;
  if (acceptedCount < totalCount) return `${acceptedCount} of the ${sessions}`;
  return totalCount === 1 ? `the ${sessions}` : `all ${sessions}`;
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
