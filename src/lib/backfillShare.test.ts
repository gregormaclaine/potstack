import { describe, expect, it } from 'vitest';
import {
  backfillShareParties,
  backfillSharesOnLinkAccept,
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

  it.each(['PENDING', 'ACCEPTED', 'REJECTED'])(
    'leaves out an entry that already has a %s Session Invite',
    inviteStatus => {
      const alreadyShared = entry(1, { inviteStatus });
      const neverShared = entry(2);

      expect(eligibleForBackfillShare([alreadyShared, neverShared])).toEqual([neverShared]);
    },
  );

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
