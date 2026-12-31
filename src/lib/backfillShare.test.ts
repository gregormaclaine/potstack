import { describe, expect, it } from 'vitest';
import {
  answerBackfillShare,
  backfillShareParties,
  backfillShareIsGone,
  backfillShareNeedsReview,
  backfillShareReviewList,
  backfillSharesOnLinkAccept,
  canAnswerBackfillShare,
  countPastSessions,
  eligibleBackfillShareCounts,
  eligibleForBackfillShare,
} from '@/lib/backfillShare';

/** One of the linked Player's entries in the sender's Owned Sessions. */
function entry(sessionPlayerId: number, overrides: Partial<Parameters<typeof eligibleForBackfillShare>[0][number]> = {}) {
  return {
    sessionId: sessionPlayerId + 1000,
    sessionPlayerId,
    buyIn: 50,
    cashOut: 80,
    inviteStatus: null,
    hasSharedSession: false,
    ...overrides,
  };
}

describe('eligibleForBackfillShare', () => {
  it('includes a Session where the linked Player has a recorded result and no Session Invite', () => {
    const recorded = entry(1);

    expect(eligibleForBackfillShare([recorded])).toEqual([recorded]);
  });

  it('leaves out a presence-only entry, which has no buy-in or cash-out', () => {
    const presenceOnly = entry(1, { buyIn: null, cashOut: null });
    const recorded = entry(2);

    expect(eligibleForBackfillShare([presenceOnly, recorded])).toEqual([recorded]);
  });

  it.each([
    ['buy-in', { buyIn: null }],
    ['cash-out', { cashOut: null }],
  ])('leaves out an entry with no %s, since the result is not recorded', (_missing, overrides) => {
    expect(eligibleForBackfillShare([entry(1, overrides)])).toEqual([]);
  });

  it('counts a recorded result of zero as recorded', () => {
    const brokeEven = entry(1, { buyIn: 0, cashOut: 0 });

    expect(eligibleForBackfillShare([brokeEven])).toEqual([brokeEven]);
  });

  it.each(['PENDING', 'ACCEPTED', 'REJECTED'] as const)(
    'leaves out an entry that already has a %s Session Invite',
    inviteStatus => {
      const alreadyShared = entry(1, { inviteStatus });
      const neverShared = entry(2);

      expect(eligibleForBackfillShare([alreadyShared, neverShared])).toEqual([neverShared]);
    },
  );

  it('leaves out an entry that already has a Shared Session, whose Session Invite went with a deleted Player Link', () => {
    const alreadyAccepted = entry(1, { hasSharedSession: true });
    const neverShared = entry(2);

    expect(eligibleForBackfillShare([alreadyAccepted, neverShared])).toEqual([neverShared]);
  });

  it('finds nothing when the linked Player is in none of the Sessions', () => {
    expect(eligibleForBackfillShare([])).toEqual([]);
  });

  it('finds nothing when every entry is presence-only or already has a Session Invite', () => {
    const entries = [entry(1, { buyIn: null, cashOut: null }), entry(2, { inviteStatus: 'REJECTED' })];

    expect(eligibleForBackfillShare(entries)).toEqual([]);
  });
});

describe('eligibleBackfillShareCounts', () => {
  const DANA = 70;
  const ROBIN = 71;

  it('counts the eligible Sessions of each Player separately', () => {
    const entries = [
      { ...entry(1), playerId: DANA },
      { ...entry(2), playerId: ROBIN },
      { ...entry(3), playerId: DANA },
    ];

    expect(eligibleBackfillShareCounts(entries)).toEqual(new Map([[DANA, 2], [ROBIN, 1]]));
  });

  it('counts only what a Backfill Share would include', () => {
    const entries = [
      { ...entry(1), playerId: DANA },
      { ...entry(2, { buyIn: null, cashOut: null }), playerId: DANA },
      { ...entry(3, { inviteStatus: 'REJECTED' }), playerId: DANA },
      { ...entry(4, { hasSharedSession: true }), playerId: DANA },
    ];

    expect(eligibleBackfillShareCounts(entries)).toEqual(new Map([[DANA, 1]]));
  });

  it('has no count for a Player with nothing eligible', () => {
    const entries = [{ ...entry(1, { inviteStatus: 'PENDING' }), playerId: ROBIN }];

    expect(eligibleBackfillShareCounts(entries).has(ROBIN)).toBe(false);
  });
});

describe('backfillShareParties', () => {
  const SAM = 1;
  const ALEX = 2;
  const SAMS_PLAYER_FOR_ALEX = 70;
  const ALEXS_PLAYER_FOR_SAM = 80;

  /** Sam requested the link for their Player, and Alex accepted it with theirs. */
  const acceptedLink = {
    status: 'ACCEPTED',
    ownerUserId: SAM,
    ownerPlayerId: SAMS_PLAYER_FOR_ALEX,
    linkedUserId: ALEX,
    linkedPlayerId: ALEXS_PLAYER_FOR_SAM,
  };

  it('lets the requester of the link send their Sessions with their own Player to the other user', () => {
    expect(backfillShareParties(acceptedLink, SAM)).toEqual({
      ok: true,
      senderPlayerId: SAMS_PLAYER_FOR_ALEX,
      recipientUserId: ALEX,
    });
  });

  it('lets the acceptor of the link send their Sessions with their own Player back the other way', () => {
    expect(backfillShareParties(acceptedLink, ALEX)).toEqual({
      ok: true,
      senderPlayerId: ALEXS_PLAYER_FOR_SAM,
      recipientUserId: SAM,
    });
  });

  it('refuses a user who is on neither side of the link', () => {
    expect(backfillShareParties(acceptedLink, 99)).toEqual({ ok: false, reason: 'not_a_party' });
  });

  it.each(['PENDING', 'REJECTED'])('refuses a link that is %s, not accepted', status => {
    const link = { ...acceptedLink, status, linkedPlayerId: null };

    expect(backfillShareParties(link, SAM)).toEqual({ ok: false, reason: 'link_not_accepted' });
  });
});

describe('answerBackfillShare', () => {
  /** A pending Session Invite in the Backfill Share, for a Session of the same number plus 1000. */
  function invite(inviteId: number) {
    return { inviteId, sessionId: inviteId + 1000 };
  }

  it('accepts every Session Invite when the recipient accepts all', () => {
    const invites = [invite(1), invite(2), invite(3)];

    expect(answerBackfillShare(invites, 'all')).toEqual({
      accepted: invites,
      declined: [],
      summary: { acceptedCount: 3, totalCount: 3 },
    });
  });

  it('declines every Session Invite when the recipient declines all', () => {
    const invites = [invite(1), invite(2), invite(3)];

    expect(answerBackfillShare(invites, [])).toEqual({
      accepted: [],
      declined: invites,
      summary: { acceptedCount: 0, totalCount: 3 },
    });
  });

  it('accepts the selected Session Invites and declines the rest', () => {
    const answer = answerBackfillShare([invite(1), invite(2), invite(3), invite(4)], [4, 2]);

    expect(answer.accepted).toEqual([invite(2), invite(4)]);
    expect(answer.declined).toEqual([invite(1), invite(3)]);
    expect(answer.summary).toEqual({ acceptedCount: 2, totalCount: 4 });
  });

  it('leaves a Session deleted since the Backfill Share was sent out of the answer and its counts', () => {
    // Session Invite 2 went with its Session, so it is no longer among the pending ones.
    const answer = answerBackfillShare([invite(1), invite(3)], [1, 2]);

    expect(answer.accepted).toEqual([invite(1)]);
    expect(answer.declined).toEqual([invite(3)]);
    expect(answer.summary).toEqual({ acceptedCount: 1, totalCount: 2 });
  });

  it('declines a Session the recipient already has as a Shared Session, even when selected', () => {
    const answer = answerBackfillShare([invite(1), invite(2)], 'all', [1002]);

    expect(answer.accepted).toEqual([invite(1)]);
    expect(answer.declined).toEqual([invite(2)]);
    expect(answer.summary).toEqual({ acceptedCount: 1, totalCount: 2 });
  });

  it('answers an empty Backfill Share, whose Sessions were all deleted, with nothing accepted of none', () => {
    expect(answerBackfillShare([], 'all')).toEqual({
      accepted: [],
      declined: [],
      summary: { acceptedCount: 0, totalCount: 0 },
    });
  });
});

describe('backfillShareReviewList', () => {
  /** A pending Session Invite in the Backfill Share, with what the recipient reviews it by. */
  function reviewable(inviteId: number, date: string) {
    return {
      inviteId,
      sessionId: inviteId + 1000,
      date: new Date(date),
      location: 'The Vic',
      buyIn: 50,
      cashOut: 80,
      profit: 30,
    };
  }

  it("lists each Session with its date, location and the recipient's result, ticked", () => {
    const session = reviewable(1, '2026-03-14T19:00:00Z');

    expect(backfillShareReviewList([session])).toEqual([
      {
        inviteId: 1,
        sessionId: 1001,
        date: new Date('2026-03-14T19:00:00Z'),
        location: 'The Vic',
        buyIn: 50,
        cashOut: 80,
        profit: 30,
        ticked: true,
        alreadyShared: false,
        noLongerAvailable: false,
        likelyDuplicate: false,
      },
    ]);
  });

  /** The recipient's Player standing for the sender, and another of their Players. */
  const SENDER_AS_PLAYER = 7;
  const SOMEONE_ELSE = 8;

  /** One of the recipient's Owned Sessions, with the Players in it. */
  function owned(date: string, playerIds: number[]) {
    return { date: new Date(date), playerIds };
  }

  it('flags a Session when the recipient has an Owned Session on the same date with their Player for the sender, and starts it unticked', () => {
    const rows = backfillShareReviewList(
      [reviewable(1, '2026-03-14T00:00:00Z'), reviewable(2, '2026-01-10T00:00:00Z')],
      [],
      { playerForSenderId: SENDER_AS_PLAYER, ownedSessions: [owned('2026-01-10T00:00:00Z', [SOMEONE_ELSE, SENDER_AS_PLAYER])] },
    );

    expect(rows.map(({ inviteId, ticked, likelyDuplicate }) => ({ inviteId, ticked, likelyDuplicate }))).toEqual([
      { inviteId: 1, ticked: true, likelyDuplicate: false },
      { inviteId: 2, ticked: false, likelyDuplicate: true },
    ]);
  });

  it("does not flag a Session when the recipient's Owned Session on the same date does not include their Player for the sender", () => {
    const [row] = backfillShareReviewList([reviewable(1, '2026-01-10T00:00:00Z')], [], {
      playerForSenderId: SENDER_AS_PLAYER,
      ownedSessions: [owned('2026-01-10T00:00:00Z', [SOMEONE_ELSE])],
    });

    expect(row).toMatchObject({ likelyDuplicate: false, ticked: true });
  });

  it("does not flag a Session when the recipient's Owned Session with the sender was on another date", () => {
    const [row] = backfillShareReviewList([reviewable(1, '2026-01-10T00:00:00Z')], [], {
      playerForSenderId: SENDER_AS_PLAYER,
      ownedSessions: [owned('2026-01-11T00:00:00Z', [SENDER_AS_PLAYER])],
    });

    expect(row).toMatchObject({ likelyDuplicate: false, ticked: true });
  });

  it("does not flag a Session on the strength of the recipient's Shared Sessions", () => {
    // The recipient has Session 1001 as a Shared Session through another Player Link, and
    // no Owned Session at all: only Owned Sessions can flag.
    const [row] = backfillShareReviewList([reviewable(1, '2026-01-10T00:00:00Z')], [1001], {
      playerForSenderId: SENDER_AS_PLAYER,
      ownedSessions: [],
    });

    expect(row).toMatchObject({ likelyDuplicate: false, alreadyShared: true });
  });

  it('flags nothing when the recipient has no Player standing for the sender', () => {
    const [row] = backfillShareReviewList([reviewable(1, '2026-01-10T00:00:00Z')], [], {
      playerForSenderId: null,
      ownedSessions: [owned('2026-01-10T00:00:00Z', [SOMEONE_ELSE])],
    });

    expect(row).toMatchObject({ likelyDuplicate: false, ticked: true });
  });

  it('declines a flagged Session when answered with the default ticks, and accepts it once the recipient ticks it', () => {
    const rows = backfillShareReviewList(
      [reviewable(1, '2026-03-14T00:00:00Z'), reviewable(2, '2026-01-10T00:00:00Z')],
      [],
      { playerForSenderId: SENDER_AS_PLAYER, ownedSessions: [owned('2026-01-10T00:00:00Z', [SENDER_AS_PLAYER])] },
    );
    const defaults = rows.filter(row => row.ticked).map(row => row.inviteId);

    expect(answerBackfillShare(rows, defaults).accepted.map(invite => invite.inviteId)).toEqual([1]);
    expect(answerBackfillShare(rows, [...defaults, 2]).accepted.map(invite => invite.inviteId)).toEqual([1, 2]);
  });

  it('lists the most recent Session first', () => {
    const rows = backfillShareReviewList([
      reviewable(1, '2026-01-10T19:00:00Z'),
      reviewable(2, '2026-03-14T19:00:00Z'),
      reviewable(3, '2025-11-02T19:00:00Z'),
    ]);

    expect(rows.map(row => row.inviteId)).toEqual([2, 1, 3]);
  });

  it('starts a Session the recipient already has as a Shared Session unticked, since it cannot be accepted twice', () => {
    const rows = backfillShareReviewList(
      [reviewable(1, '2026-03-14T19:00:00Z'), reviewable(2, '2026-01-10T19:00:00Z')],
      [1002],
    );

    expect(rows.map(({ inviteId, ticked, alreadyShared }) => ({ inviteId, ticked, alreadyShared }))).toEqual([
      { inviteId: 1, ticked: true, alreadyShared: false },
      { inviteId: 2, ticked: false, alreadyShared: true },
    ]);
  });

  it("marks a Session whose entry is another user's Shared Session as no longer available, not as the recipient's, and starts it unticked", () => {
    const rows = backfillShareReviewList(
      [reviewable(1, '2026-03-14T19:00:00Z'), reviewable(2, '2026-01-10T19:00:00Z')],
      [],
      undefined,
      [1002],
    );

    expect(
      rows.map(({ inviteId, ticked, alreadyShared, noLongerAvailable }) => ({ inviteId, ticked, alreadyShared, noLongerAvailable })),
    ).toEqual([
      { inviteId: 1, ticked: true, alreadyShared: false, noLongerAvailable: false },
      { inviteId: 2, ticked: false, alreadyShared: false, noLongerAvailable: true },
    ]);
  });

  it('has no row for a Session deleted since the Backfill Share was sent', () => {
    // Session Invite 2 went with its Session, so it is no longer among the pending ones.
    const rows = backfillShareReviewList([
      reviewable(1, '2026-03-14T19:00:00Z'),
      reviewable(3, '2026-01-10T19:00:00Z'),
    ]);

    expect(rows.map(row => row.sessionId)).toEqual([1001, 1003]);
  });

  it('is empty once every Session in the Backfill Share has been deleted', () => {
    expect(backfillShareReviewList([])).toEqual([]);
  });

  it('accepts everything but the rows the recipient unticked, when answered with what is left ticked', () => {
    const rows = backfillShareReviewList([
      reviewable(1, '2026-03-14T19:00:00Z'),
      reviewable(2, '2026-02-20T19:00:00Z'),
      reviewable(3, '2026-01-10T19:00:00Z'),
    ]);
    const stillTicked = rows.filter(row => row.ticked && row.inviteId !== 2).map(row => row.inviteId);

    const answer = answerBackfillShare(rows, stillTicked);

    expect(answer.accepted.map(invite => invite.inviteId)).toEqual([1, 3]);
    expect(answer.declined.map(invite => invite.inviteId)).toEqual([2]);
    expect(answer.summary).toEqual({ acceptedCount: 2, totalCount: 3 });
  });
});

describe('backfillShareNeedsReview', () => {
  it('needs the review list seen before accepting when a Session in it is flagged as a likely duplicate', () => {
    expect(backfillShareNeedsReview([{ likelyDuplicate: false }, { likelyDuplicate: true }])).toBe(true);
  });

  it('can be accepted in full without the review list when nothing in it is flagged', () => {
    expect(backfillShareNeedsReview([{ likelyDuplicate: false }, { likelyDuplicate: false }])).toBe(false);
  });

  it('can be accepted in full without the review list when it is empty', () => {
    expect(backfillShareNeedsReview([])).toBe(false);
  });
});

describe('canAnswerBackfillShare', () => {
  const ALEX = 2;
  const pendingShare = { status: 'PENDING' as const, recipientUserId: ALEX };

  it('lets the recipient answer a pending Backfill Share', () => {
    expect(canAnswerBackfillShare(pendingShare, ALEX)).toEqual({ ok: true });
  });

  it('refuses a Backfill Share that has already been answered', () => {
    expect(canAnswerBackfillShare({ ...pendingShare, status: 'ANSWERED' }, ALEX)).toEqual({
      ok: false,
      reason: 'already_answered',
    });
  });

  it('refuses anyone but the recipient, including the sender', () => {
    expect(canAnswerBackfillShare(pendingShare, 1)).toEqual({ ok: false, reason: 'not_recipient' });
  });
});

describe('backfillSharesOnLinkAccept', () => {
  const SAM = 1;
  const ALEX = 2;

  /** Sam requested the link, and Alex is accepting it. */
  function link(backfillShareOnAccept: boolean) {
    return { ownerUserId: SAM, linkedUserId: ALEX, backfillShareOnAccept };
  }

  it('starts the requester\'s Backfill Share when they ticked the box on their link request', () => {
    expect(backfillSharesOnLinkAccept(link(true), false)).toEqual([
      { senderUserId: SAM, startedFrom: 'link_request' },
    ]);
  });

  it('starts none when neither the requester nor the acceptor ticked the box', () => {
    expect(backfillSharesOnLinkAccept(link(false), false)).toEqual([]);
  });

  it('starts the acceptor\'s Backfill Share back to the requester when they ticked the box on accepting', () => {
    expect(backfillSharesOnLinkAccept(link(false), true)).toEqual([
      { senderUserId: ALEX, startedFrom: 'link_accept' },
    ]);
  });

  it('starts one each way when both ticked the box, each on its own', () => {
    expect(backfillSharesOnLinkAccept(link(true), true)).toEqual([
      { senderUserId: SAM, startedFrom: 'link_request' },
      { senderUserId: ALEX, startedFrom: 'link_accept' },
    ]);
  });
});

describe('backfillShareIsGone', () => {
  it('is gone once the Player Link it came through was deleted, which deletes it', () => {
    expect(backfillShareIsGone(null)).toBe(true);
  });

  it('is gone when every Session in it was deleted or lost the Player, leaving nothing to answer', () => {
    expect(backfillShareIsGone({ sessionCount: 0 })).toBe(true);
  });

  it('is still there while it holds a Session', () => {
    expect(backfillShareIsGone({ sessionCount: 1 })).toBe(false);
  });
});

describe('countPastSessions', () => {
  it.each([
    [1, '1 past session'],
    [2, '2 past sessions'],
    [12, '12 past sessions'],
    [0, '0 past sessions'],
  ])('words %i as "%s"', (count, wording) => {
    expect(countPastSessions(count)).toBe(wording);
  });
});
