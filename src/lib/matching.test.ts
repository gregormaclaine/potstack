import { describe, expect, it } from 'vitest';
import {
  buildMatchState,
  countPlayersToMatch,
  listPlayersToMatch,
  matchParties,
  planMatches,
  resolveSessionEntries,
  sessionMatchClashes,
  type MatchChange,
  type MatchState,
} from '@/lib/matching';

const BEN = { id: 1, name: 'Ben' };
const TOM = { id: 2, name: 'Tom' };
const CARA = { id: 3, name: 'Cara' };

const TOM_S = 101;
const TOMMY = 102;
const CAZ = 103;
/** Ben's Player for the user. */
const ME = 199;

const BENS_NAMES: Record<number, string> = { [TOM_S]: 'Tom S', [TOMMY]: 'Tommy', [CAZ]: 'Caz', [ME]: 'Me' };

/** A Shared Session from Ben on the given day of May, holding the user and the given Players of Ben's. */
function makeSession(day: number, playerIds: number[], names: Record<number, string> = {}): MatchState['sharedSessions'][number] {
  return {
    sessionId: day,
    date: new Date(Date.UTC(2026, 4, day)).toISOString(),
    ownSessionPlayerId: day * 1000 + ME,
    entries: [ME, ...playerIds].map(playerId => ({
      sessionPlayerId: day * 1000 + playerId,
      playerId,
      playerName: names[playerId] ?? BENS_NAMES[playerId] ?? `Player ${playerId}`,
    })),
  };
}

function makeState(overrides: Partial<MatchState> = {}): MatchState {
  return {
    ownPlayers: [BEN, TOM, CARA],
    myPlayerForOtherId: BEN.id,
    otherPlayerForMeId: ME,
    sharedSessions: [],
    accounts: [],
    equivalences: [],
    ...overrides,
  };
}

function match(fromPlayerId: number, toPlayer: { id: number }) {
  return { fromPlayerId, toPlayerId: toPlayer.id };
}

describe('resolveSessionEntries', () => {
  /** One Shared Session from Ben, holding the given Players of Ben's. */
  function resolve(
    fromPlayerIds: number[],
    { accounts = {}, matches = {}, recorderPlayerId = BEN.id }: {
      accounts?: Record<number, typeof TOM>;
      matches?: Record<number, typeof TOM>;
      recorderPlayerId?: number | null;
    },
  ) {
    return Object.fromEntries(
      resolveSessionEntries({
        fromPlayerIds,
        recorderPlayerId,
        accountFor: id => accounts[id],
        matchFor: id => matches[id],
      }),
    );
  }

  it('resolves through accounts first, then Matches, and leaves the rest out', () => {
    expect(resolve([TOM_S, TOMMY, CAZ], { accounts: { [TOM_S]: TOM }, matches: { [TOM_S]: BEN, [CAZ]: CARA } })).toEqual({
      [TOM_S]: { via: 'playerLink', player: TOM },
      [CAZ]: { via: 'equivalence', player: CARA },
    });
  });

  it('leaves both of two clashing Matches unmatched, without touching the others', () => {
    const matches = { [TOM_S]: TOM, [TOMMY]: TOM, [CAZ]: CARA };

    expect(resolve([TOM_S, TOMMY, CAZ], { matches })).toEqual({ [CAZ]: { via: 'equivalence', player: CARA } });
  });

  it('keeps each of them in a Session holding only one', () => {
    const matches = { [TOM_S]: TOM, [TOMMY]: TOM };

    expect(resolve([TOM_S], { matches })).toEqual({ [TOM_S]: { via: 'equivalence', player: TOM } });
    expect(resolve([TOMMY], { matches })).toEqual({ [TOMMY]: { via: 'equivalence', player: TOM } });
  });

  it('lets an account win over clashing Matches', () => {
    expect(resolve([TOM_S, TOMMY], { accounts: { [TOMMY]: TOM }, matches: { [TOM_S]: TOM } })).toEqual({
      [TOMMY]: { via: 'playerLink', player: TOM },
    });
  });

  it('lets the recorder win over a clashing Match', () => {
    expect(resolve([TOM_S], { matches: { [TOM_S]: BEN } })).toEqual({});
  });

  it('has no recorder to clash with once the Player Link is gone', () => {
    expect(resolve([TOM_S], { accounts: { [TOM_S]: TOM }, recorderPlayerId: null })).toEqual({
      [TOM_S]: { via: 'playerLink', player: TOM },
    });
  });
});

describe('sessionMatchClashes', () => {
  /** The clashes in one Shared Session from Ben, holding the given Players of Ben's. */
  function clashes(
    fromPlayerIds: number[],
    { accounts = {}, matches = {} }: { accounts?: Record<number, typeof TOM>; matches?: Record<number, typeof TOM> },
  ) {
    return Object.fromEntries(
      sessionMatchClashes({
        fromPlayerIds,
        recorderPlayerId: BEN.id,
        accountFor: id => accounts[id],
        matchFor: id => matches[id],
      }),
    );
  }

  it('says who each of two clashing Matches is to, and which other entry it clashes with', () => {
    expect(clashes([TOM_S, TOMMY, CAZ], { matches: { [TOM_S]: TOM, [TOMMY]: TOM, [CAZ]: CARA } })).toEqual({
      [TOM_S]: { player: TOM, alreadyPresent: false, alsoMatched: [TOMMY] },
      [TOMMY]: { player: TOM, alreadyPresent: false, alsoMatched: [TOM_S] },
    });
  });

  it('says when the Player is already there through an account or as the recorder', () => {
    expect(
      clashes([TOM_S, TOMMY, CAZ], { accounts: { [TOMMY]: TOM }, matches: { [TOM_S]: TOM, [CAZ]: BEN } }),
    ).toEqual({
      [TOM_S]: { player: TOM, alreadyPresent: true, alsoMatched: [] },
      [CAZ]: { player: BEN, alreadyPresent: true, alsoMatched: [] },
    });
  });

  it('leaves out a Match an account has superseded, and an entry with no Match', () => {
    expect(clashes([TOM_S, TOMMY, CAZ], { accounts: { [TOM_S]: CARA }, matches: { [TOM_S]: TOM, [TOMMY]: TOM } })).toEqual({});
  });
});

describe('matchParties', () => {
  const link = { status: 'ACCEPTED', ownerUserId: 10, ownerPlayerId: BEN.id, linkedUserId: 20, linkedPlayerId: ME };

  it('tells the two Players of the link apart from either side', () => {
    expect(matchParties(link, 10)).toEqual({
      ok: true, otherUserId: 20, myPlayerForOtherId: BEN.id, otherPlayerForMeId: ME,
    });
    expect(matchParties(link, 20)).toEqual({
      ok: true, otherUserId: 10, myPlayerForOtherId: ME, otherPlayerForMeId: BEN.id,
    });
  });

  it('refuses anyone else, and a link that is not accepted', () => {
    expect(matchParties(link, 30)).toEqual({ ok: false, reason: 'not_a_party' });
    expect(matchParties({ ...link, status: 'PENDING', linkedPlayerId: null }, 10)).toEqual({
      ok: false, reason: 'link_not_accepted',
    });
  });
});

describe('listPlayersToMatch', () => {
  it('lists the Players in the Shared Sessions, without the entry of the user', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [TOM_S])],
      equivalences: [match(TOMMY, TOM)],
    });

    expect(listPlayersToMatch(state).map(row => row.playerId)).toEqual([TOM_S]);
  });

  it('leaves out the entry of the user even if it is not the Player Ben has linked now', () => {
    const state = makeState({ otherPlayerForMeId: 198, sharedSessions: [makeSession(1, [TOM_S])] });

    expect(listPlayersToMatch(state).map(row => row.playerId)).toEqual([TOM_S]);
  });

  it('lists nothing when there are no Shared Sessions', () => {
    expect(listPlayersToMatch(makeState())).toEqual([]);
  });

  it('gives the number of Sessions and the latest date, whatever order the Sessions come in', () => {
    const state = makeState({
      sharedSessions: [makeSession(4, [TOM_S]), makeSession(9, [TOM_S, CAZ]), makeSession(2, [TOM_S])],
    });

    expect(listPlayersToMatch(state)).toMatchObject([
      { playerId: TOM_S, playerName: 'Tom S', sessionCount: 3, latestDate: '2026-05-09T00:00:00.000Z' },
      { playerId: CAZ, playerName: 'Caz', sessionCount: 1, latestDate: '2026-05-09T00:00:00.000Z' },
    ]);
  });

  it('puts unmatched Players first by number of Sessions, then Matched ones, then those with accounts', () => {
    const [often, seldom, matched, account] = [110, 111, 112, 113];
    const state = makeState({
      sharedSessions: [
        makeSession(1, [account, matched, seldom, often]),
        makeSession(2, [account, matched, often]),
        makeSession(3, [account, matched]),
      ],
      equivalences: [match(matched, TOM)],
      accounts: [{ fromPlayerId: account, toPlayerId: CARA.id, username: 'cara99' }],
    });

    expect(listPlayersToMatch(state)).toMatchObject([
      { playerId: often, status: 'unmatched' },
      { playerId: seldom, status: 'unmatched' },
      { playerId: matched, status: 'matched', player: TOM },
      { playerId: account, status: 'account', player: CARA, username: 'cara99' },
    ]);
  });

  it('orders Players in equally many Sessions by latest date, then name', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [110]), makeSession(2, [111, 112], { 111: 'Zed', 112: 'Abe' })],
    });

    expect(listPlayersToMatch(state).map(row => row.playerId)).toEqual([112, 111, 110]);
  });

  it('shows a Match an account has superseded as resolved through the account', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [CAZ])],
      equivalences: [match(CAZ, TOM)],
      accounts: [{ fromPlayerId: CAZ, toPlayerId: CARA.id, username: 'cara99' }],
    });

    expect(listPlayersToMatch(state)).toMatchObject([{ status: 'account', player: CARA }]);
  });

  it("does not take Ben's own Match for one of the user's", () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [TOM_S])],
      equivalences: [{ fromPlayerId: TOM.id, toPlayerId: TOM_S }],
    });

    expect(listPlayersToMatch(state)).toMatchObject([{ playerId: TOM_S, status: 'unmatched' }]);
  });

  describe('clashes', () => {
    it('flags two Matches to one Player on both rows, with the Sessions they share, latest first', () => {
      const state = makeState({
        sharedSessions: [makeSession(1, [TOM_S, TOMMY]), makeSession(2, [TOM_S]), makeSession(3, [TOM_S, TOMMY])],
        equivalences: [match(TOM_S, TOM), match(TOMMY, TOM)],
      });
      const shared = [
        { sessionId: 3, date: '2026-05-03T00:00:00.000Z' },
        { sessionId: 1, date: '2026-05-01T00:00:00.000Z' },
      ];

      expect(listPlayersToMatch(state)).toMatchObject([
        { playerId: TOM_S, clashes: [{ with: { id: TOMMY, name: 'Tommy' }, sessions: shared }] },
        { playerId: TOMMY, clashes: [{ with: { id: TOM_S, name: 'Tom S' }, sessions: shared }] },
      ]);
    });

    it('flags a Match clashing with an account on both rows', () => {
      const state = makeState({
        sharedSessions: [makeSession(1, [TOM_S, TOMMY])],
        equivalences: [match(TOM_S, TOM)],
        accounts: [{ fromPlayerId: TOMMY, toPlayerId: TOM.id, username: 'tom' }],
      });

      expect(listPlayersToMatch(state)).toMatchObject([
        { playerId: TOM_S, status: 'matched', clashes: [{ with: { id: TOMMY } }] },
        { playerId: TOMMY, status: 'account', clashes: [{ with: { id: TOM_S } }] },
      ]);
    });

    it('flags a Match to the Player for Ben as clashing with the recorder', () => {
      const state = makeState({
        sharedSessions: [makeSession(1, [TOM_S])],
        equivalences: [match(TOM_S, BEN)],
      });

      expect(listPlayersToMatch(state)).toMatchObject([{ clashes: [{ with: 'recorder', sessions: [{ sessionId: 1 }] }] }]);
    });

    it('flags nothing when the two never shared a Session', () => {
      const state = makeState({
        sharedSessions: [makeSession(1, [TOM_S]), makeSession(2, [TOMMY])],
        equivalences: [match(TOM_S, TOM), match(TOMMY, TOM)],
      });

      expect(listPlayersToMatch(state)).toMatchObject([{ clashes: [] }, { clashes: [] }]);
    });
  });
});

describe('countPlayersToMatch', () => {
  it('counts the rows that are unmatched and Matched, leaving out those with accounts', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [110, 111, TOM_S, CAZ])],
      equivalences: [match(TOM_S, TOM), match(TOMMY, TOM)],
      accounts: [{ fromPlayerId: CAZ, toPlayerId: CARA.id, username: 'cara99' }],
    });

    expect(countPlayersToMatch(state)).toEqual({ unmatched: 2, matched: 1 });
    expect(listPlayersToMatch(state).filter(row => row.status === 'unmatched')).toHaveLength(2);
  });
});

describe('planMatches', () => {
  const to = (fromPlayerId: number, player: { id: number }): MatchChange => ({ fromPlayerId, target: { playerId: player.id } });
  const toNew = (fromPlayerId: number, newName: string): MatchChange => ({ fromPlayerId, target: { newName } });
  const remove = (fromPlayerId: number): MatchChange => ({ fromPlayerId, target: null });

  const together = [makeSession(1, [TOM_S, TOMMY, CAZ])];
  const apart = [makeSession(1, [TOM_S, CAZ]), makeSession(2, [TOMMY])];

  it('sorts the changes into what to create, set and remove, and counts them', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [110, 111, 112, 113])],
      equivalences: [match(111, TOM), match(112, CARA)],
    });

    expect(planMatches(state, [toNew(110, ' Dave '), to(111, CARA), remove(112)])).toEqual({
      ok: true,
      create: ['Dave'],
      set: [
        { fromPlayerId: 110, target: { newName: 'Dave' } },
        { fromPlayerId: 111, target: { playerId: CARA.id } },
      ],
      remove: [112],
      counts: { added: 1, changed: 1, removed: 1, created: 1 },
    });
  });

  it('has nothing to do for a choice that is already saved, or a removal of nothing', () => {
    const state = makeState({ sharedSessions: together, equivalences: [match(TOM_S, TOM)] });

    expect(planMatches(state, [to(TOM_S, TOM), remove(CAZ)])).toMatchObject({
      ok: true, set: [], remove: [], counts: { added: 0, changed: 0, removed: 0, created: 0 },
    });
  });

  describe('a target taken in the same Session', () => {
    it('allows two Players who never shared a Session to be one Player', () => {
      expect(planMatches(makeState({ sharedSessions: apart }), [to(TOM_S, TOM), to(TOMMY, TOM)])).toMatchObject({ ok: true });
    });

    it('refuses both when two who did are chosen together, saying who they clash with', () => {
      const sessions = [{ sessionId: 1, date: '2026-05-01T00:00:00.000Z' }];

      expect(planMatches(makeState({ sharedSessions: together }), [to(TOM_S, TOM), to(TOMMY, TOM), to(CAZ, CARA)])).toEqual({
        ok: false,
        refusals: [
          { fromPlayerId: TOM_S, reason: 'taken', clashes: [{ with: { id: TOMMY, name: 'Tommy' }, sessions }] },
          { fromPlayerId: TOMMY, reason: 'taken', clashes: [{ with: { id: TOM_S, name: 'Tom S' }, sessions }] },
        ],
      });
    });

    it('refuses only the new choice when the other is already saved', () => {
      const state = makeState({ sharedSessions: together, equivalences: [match(TOM_S, TOM)] });

      expect(planMatches(state, [to(TOMMY, TOM)])).toMatchObject({
        ok: false, refusals: [{ fromPlayerId: TOMMY, reason: 'taken' }],
      });
    });

    it('refuses a Player taken through an account', () => {
      const state = makeState({
        sharedSessions: together,
        accounts: [{ fromPlayerId: TOM_S, toPlayerId: TOM.id, username: 'tom' }],
      });

      expect(planMatches(state, [to(TOMMY, TOM)])).toMatchObject({
        ok: false, refusals: [{ fromPlayerId: TOMMY, reason: 'taken', clashes: [{ with: { id: TOM_S } }] }],
      });
    });

    it('refuses a new name shared by two who did, and one that is an existing Player', () => {
      expect(planMatches(makeState({ sharedSessions: together }), [toNew(TOM_S, 'Dave'), toNew(TOMMY, 'dave ')])).toMatchObject({
        ok: false, refusals: [{ fromPlayerId: TOM_S, reason: 'taken' }, { fromPlayerId: TOMMY, reason: 'taken' }],
      });
      expect(planMatches(makeState({ sharedSessions: together }), [to(TOM_S, TOM), toNew(TOMMY, 'Tom')])).toMatchObject({
        ok: false, refusals: [{ fromPlayerId: TOM_S, reason: 'taken' }, { fromPlayerId: TOMMY, reason: 'taken' }],
      });
    });

    it('allows swapping two Matches, and taking over one being removed', () => {
      const state = makeState({
        sharedSessions: together,
        equivalences: [match(TOM_S, CARA), match(CAZ, TOM)],
      });

      expect(planMatches(state, [to(TOM_S, TOM), to(CAZ, CARA)])).toMatchObject({ ok: true, counts: { changed: 2 } });
      expect(planMatches(state, [remove(CAZ), to(TOMMY, TOM)])).toMatchObject({ ok: true });
    });

    it('does not let a clash that is already saved block other changes, or its own removal', () => {
      const state = makeState({
        sharedSessions: together,
        equivalences: [match(TOM_S, TOM), match(TOMMY, TOM)],
      });

      expect(planMatches(state, [to(CAZ, CARA)])).toMatchObject({ ok: true });
      expect(planMatches(state, [to(TOM_S, TOM), remove(TOMMY)])).toMatchObject({ ok: true, remove: [TOMMY] });
    });
  });

  describe('new names', () => {
    it('uses the Player who already has the name, preferring the exact spelling', () => {
      const lowerTom = { id: 9, name: 'tom' };
      const state = makeState({ ownPlayers: [BEN, lowerTom, TOM, CARA], sharedSessions: together });

      expect(planMatches(state, [toNew(TOM_S, ' Tom '), toNew(CAZ, 'CARA')])).toMatchObject({
        ok: true,
        create: [],
        set: [{ target: { playerId: TOM.id } }, { target: { playerId: CARA.id } }],
        counts: { added: 2, created: 0 },
      });
    });

    it('creates one Player for the same new name on two rows', () => {
      expect(planMatches(makeState({ sharedSessions: apart }), [toNew(TOM_S, 'Dave'), toNew(TOMMY, 'dave')])).toMatchObject({
        ok: true,
        create: ['Dave'],
        set: [{ target: { newName: 'Dave' } }, { target: { newName: 'Dave' } }],
        counts: { added: 2, created: 1 },
      });
    });

    it('refuses a blank name', () => {
      expect(planMatches(makeState({ sharedSessions: together }), [toNew(TOM_S, '  ')])).toEqual({
        ok: false, refusals: [{ fromPlayerId: TOM_S, reason: 'blank_name' }],
      });
    });
  });

  it('refuses the Player for Ben, by id or by name', () => {
    const state = makeState({ sharedSessions: together });

    expect(planMatches(state, [to(TOM_S, BEN), toNew(CAZ, 'ben')])).toEqual({
      ok: false,
      refusals: [{ fromPlayerId: TOM_S, reason: 'recorder' }, { fromPlayerId: CAZ, reason: 'recorder' }],
    });
  });

  it('allows a Player linked to another account who is not in the Session', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [CAZ]), makeSession(2, [110])],
      accounts: [{ fromPlayerId: 110, toPlayerId: CARA.id, username: 'cara99' }],
    });

    expect(planMatches(state, [to(CAZ, CARA)])).toMatchObject({ ok: true });
  });

  it("refuses a target that is not one of the user's Players", () => {
    expect(planMatches(makeState({ sharedSessions: together }), [to(TOM_S, { id: 999 })])).toEqual({
      ok: false, refusals: [{ fromPlayerId: TOM_S, reason: 'unknown_target' }],
    });
  });

  it('refuses to change or remove a Player who is unlisted, the user, or resolved through an account', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [CAZ])],
      accounts: [{ fromPlayerId: CAZ, toPlayerId: CARA.id, username: 'cara99' }],
      equivalences: [match(CAZ, TOM)],
    });
    const refusals = [
      { fromPlayerId: TOMMY, reason: 'not_shared' },
      { fromPlayerId: ME, reason: 'own_entry' },
      { fromPlayerId: CAZ, reason: 'has_account' },
    ];

    expect(planMatches(state, [to(TOMMY, TOM), to(ME, TOM), to(CAZ, TOM)])).toEqual({ ok: false, refusals });
    expect(planMatches(state, [remove(TOMMY), remove(ME), remove(CAZ)])).toEqual({ ok: false, refusals });
  });

  it('refuses a Player changed twice in one Save, once', () => {
    expect(planMatches(makeState({ sharedSessions: together }), [to(TOM_S, TOM), to(TOM_S, CARA)])).toEqual({
      ok: false, refusals: [{ fromPlayerId: TOM_S, reason: 'repeated' }],
    });
  });

  it('does not refuse a row because of a choice that is itself refused', () => {
    const state = makeState({ sharedSessions: together, equivalences: [match(TOM_S, TOM)] });

    expect(planMatches(state, [to(TOM_S, { id: 999 }), to(TOMMY, TOM)])).toEqual({
      ok: false, refusals: [{ fromPlayerId: TOM_S, reason: 'unknown_target' }],
    });
  });

  it('returns a Player to unmatched once the Match is removed', () => {
    const state = makeState({ sharedSessions: [makeSession(1, [TOM_S])], equivalences: [match(TOM_S, TOM)] });
    const plan = planMatches(state, [remove(TOM_S)]);

    expect(plan).toMatchObject({ ok: true, remove: [TOM_S] });
    const removed = plan.ok ? plan.remove : [];
    const after = { ...state, equivalences: state.equivalences.filter(row => !removed.includes(row.fromPlayerId)) };
    expect(listPlayersToMatch(after)).toMatchObject([{ playerId: TOM_S, status: 'unmatched' }]);
    expect(countPlayersToMatch(after)).toEqual({ unmatched: 1, matched: 0 });
  });
});

describe('suggestions', () => {
  /** What is suggested for each unmatched Player, by the user's Player and why. */
  function suggestions(state: MatchState, draft: MatchChange[] = []) {
    return Object.fromEntries(
      listPlayersToMatch(state, draft).flatMap(row =>
        row.status === 'unmatched' && row.suggestion
          ? [[row.playerId, [row.suggestion.player.name, row.suggestion.reason]]]
          : [],
      ),
    );
  }

  /** The user's own Players by name, after the one for Ben. */
  function own(...names: string[]) {
    return [BEN, ...names.map((name, i) => ({ id: 50 + i, name }))];
  }

  function acceptAll(state: MatchState): MatchChange[] {
    return listPlayersToMatch(state).flatMap(row =>
      row.status === 'unmatched' && row.suggestion
        ? [{ fromPlayerId: row.playerId, target: { playerId: row.suggestion.player.id } }]
        : [],
    );
  }

  it("suggests the Player Ben has Matched to his", () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [CAZ])],
      equivalences: [{ fromPlayerId: CARA.id, toPlayerId: CAZ }],
    });

    expect(suggestions(state)).toEqual({ [CAZ]: ['Cara', 'their_match'] });
    expect(countPlayersToMatch(state)).toEqual({ unmatched: 1, matched: 0 });
  });

  it('suggests a Player with the same name, ignoring case', () => {
    const state = makeState({ sharedSessions: [makeSession(1, [110], { 110: 'cARA' })] });

    expect(suggestions(state)).toEqual({ 110: ['Cara', 'same_name'] });
  });

  it.each([
    ['Tom S', 'Tom'],
    ['tom', 'Tom Smith'],
  ])('suggests for "%s" the only Player it partly names, "%s"', (theirs, mine) => {
    const state = makeState({ ownPlayers: own(mine, 'Cara'), sharedSessions: [makeSession(1, [110], { 110: theirs })] });

    expect(suggestions(state)).toEqual({ 110: [mine, 'partial_name'] });
  });

  it.each([
    ['Tom', 'Tomas'],
    ['Tomas', 'Tom'],
    ['Tom S', 'Tom Smith'],
    ['Big Tom', 'Tom'],
  ])('does not suggest for "%s" the Player "%s"', (theirs, mine) => {
    const state = makeState({ ownPlayers: own(mine), sharedSessions: [makeSession(1, [110], { 110: theirs })] });

    expect(suggestions(state)).toEqual({});
  });

  it('suggests nothing when two Players partly fit equally', () => {
    const state = makeState({
      ownPlayers: own('Tom Smith', 'Tom Brown'),
      sharedSessions: [makeSession(1, [110], { 110: 'Tom' })],
    });

    expect(suggestions(state)).toEqual({});
  });

  it("prefers Ben's Match to the same name, and the same name to a partial one", () => {
    const names = { 110: 'Tom' };
    const state = makeState({ ownPlayers: own('Tom', 'Tom Smith', 'Cara'), sharedSessions: [makeSession(1, [110], names)] });

    expect(suggestions(state)).toEqual({ 110: ['Tom', 'same_name'] });
    expect(suggestions({ ...state, equivalences: [{ fromPlayerId: 52, toPlayerId: 110 }] })).toEqual({
      110: ['Cara', 'their_match'],
    });
  });

  it('suggests nothing when Ben has Matched several Players to one of his, even if a name fits', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [110], { 110: 'Tom' })],
      equivalences: [{ fromPlayerId: TOM.id, toPlayerId: 110 }, { fromPlayerId: CARA.id, toPlayerId: 110 }],
    });

    expect(suggestions(state)).toEqual({});
  });

  it('suggests no partial name when several Players have the same name', () => {
    const state = makeState({
      ownPlayers: own('Tom', 'tom', 'Tom Smith'),
      sharedSessions: [makeSession(1, [110], { 110: 'Tom' })],
    });

    expect(suggestions(state)).toEqual({});
  });

  it('still suggests nothing when a Save would refuse one of several fitting equally', () => {
    const state = makeState({
      ownPlayers: own('Tom', 'tom', 'Tom Smith'),
      sharedSessions: [makeSession(1, [110, CAZ], { 110: 'Tom' })],
      equivalences: [match(CAZ, { id: 50 })],
    });

    expect(suggestions(state)).toEqual({});
  });

  it('goes on to a weaker reason when a Save would refuse every stronger fit', () => {
    const state = makeState({
      ownPlayers: own('Tom', 'Tom Smith'),
      sharedSessions: [makeSession(1, [110, CAZ], { 110: 'Tom' })],
      equivalences: [match(CAZ, { id: 50 })],
    });

    expect(suggestions(state)).toEqual({ 110: ['Tom Smith', 'partial_name'] });
  });

  it('suggests nothing that a Save would refuse', () => {
    const names = { 110: 'Ben', 111: 'Tom', 112: 'Cara' };
    const state = makeState({
      sharedSessions: [makeSession(1, [110, 111, 112, TOMMY, CAZ], names)],
      equivalences: [match(TOMMY, TOM)],
      accounts: [{ fromPlayerId: CAZ, toPlayerId: CARA.id, username: 'cara99' }],
    });

    expect(suggestions(state)).toEqual({});
  });

  it('gives a contested Player to the stronger suggestion', () => {
    const state = makeState({ sharedSessions: [makeSession(1, [110, TOM_S], { 110: 'Tom' })] });

    expect(suggestions(state)).toEqual({ 110: ['Tom', 'same_name'] });
    expect(planMatches(state, acceptAll(state))).toMatchObject({ ok: true, counts: { added: 1 } });
  });

  it('suggests a contested Player to neither of two equal rows', () => {
    const names = { 110: 'Tom S', 111: 'Tom B', 112: 'Cara' };
    const state = makeState({ sharedSessions: [makeSession(1, [110, 111, 112], names)] });

    expect(suggestions(state)).toEqual({ 112: ['Cara', 'same_name'] });
    expect(planMatches(state, acceptAll(state))).toMatchObject({ ok: true, counts: { added: 1 } });
  });

  it('suggests one Player for two rows that never shared a Session', () => {
    const names = { 110: 'Tom S', 111: 'Tom B' };
    const state = makeState({ sharedSessions: [makeSession(1, [110], names), makeSession(2, [111], names)] });

    expect(suggestions(state)).toEqual({ 110: ['Tom', 'partial_name'], 111: ['Tom', 'partial_name'] });
    expect(planMatches(state, acceptAll(state))).toMatchObject({ ok: true, counts: { added: 2 } });
  });

  it('takes the unsaved choices into account', () => {
    const state = makeState({
      sharedSessions: [makeSession(1, [TOM_S, TOMMY, CAZ, 110], { 110: 'Cara' })],
      equivalences: [match(CAZ, CARA)],
    });

    expect(suggestions(state)).toEqual({ [TOM_S]: ['Tom', 'partial_name'] });
    expect(
      suggestions(state, [
        { fromPlayerId: TOMMY, target: { playerId: TOM.id } },
        { fromPlayerId: CAZ, target: null },
      ]),
    ).toEqual({ 110: ['Cara', 'same_name'] });
  });
});

describe('buildMatchState', () => {
  const USER = 1;
  const BEN_USER = 2;
  const CARA_USER = 3;

  function makeLink(owner: [userId: number, playerId: number], linked: [userId: number, playerId: number | null]) {
    const names: Record<number, string> = { [USER]: 'me', [BEN_USER]: 'ben', [CARA_USER]: 'cara' };
    return {
      ownerUserId: owner[0],
      ownerPlayerId: owner[1],
      ownerUsername: names[owner[0]],
      linkedUserId: linked[0],
      linkedPlayerId: linked[1],
      linkedUsername: names[linked[0]],
    };
  }

  const WITH_BEN = makeLink([USER, BEN.id], [BEN_USER, ME]);

  function build(rows: Partial<Parameters<typeof buildMatchState>[0]>) {
    return buildMatchState({
      userId: USER,
      otherUserId: BEN_USER,
      myPlayerForOtherId: BEN.id,
      otherPlayerForMeId: ME,
      ownPlayers: [BEN, TOM, CARA],
      sharedSessions: [makeSession(1, [TOM_S, CAZ])],
      acceptedLinks: [WITH_BEN],
      equivalences: [],
      ...rows,
    });
  }

  it('finds a Player who is one of the user\'s through an account, whoever requested each link', () => {
    const account = [{ fromPlayerId: CAZ, toPlayerId: CARA.id, username: 'cara' }];

    expect(
      build({ acceptedLinks: [WITH_BEN, makeLink([USER, CARA.id], [CARA_USER, 301]), makeLink([BEN_USER, CAZ], [CARA_USER, 302])] }).accounts,
    ).toEqual(account);
    expect(
      build({ acceptedLinks: [WITH_BEN, makeLink([CARA_USER, 301], [USER, CARA.id]), makeLink([CARA_USER, 302], [BEN_USER, CAZ])] }).accounts,
    ).toEqual(account);
  });

  it('has no account for someone only one of the two users is linked with', () => {
    expect(build({ acceptedLinks: [WITH_BEN, makeLink([BEN_USER, CAZ], [CARA_USER, 302])] }).accounts).toEqual([]);
    expect(build({ acceptedLinks: [WITH_BEN, makeLink([USER, CARA.id], [CARA_USER, 301])] }).accounts).toEqual([]);
  });

  it('resolves a Player who stands for two accounts if the user is linked with either', () => {
    const DAN_USER = 4;
    const cazIsCara = makeLink([BEN_USER, CAZ], [CARA_USER, 302]);
    const cazIsDan = { ...makeLink([DAN_USER, 401], [BEN_USER, CAZ]), ownerUsername: 'dan' };
    const withCara = makeLink([USER, CARA.id], [CARA_USER, 301]);
    const withDan = { ...makeLink([USER, TOM.id], [DAN_USER, 402]), linkedUsername: 'dan' };
    const asCara = [{ fromPlayerId: CAZ, toPlayerId: CARA.id, username: 'cara' }];

    expect(build({ acceptedLinks: [WITH_BEN, cazIsCara, cazIsDan, withCara] }).accounts).toEqual(asCara);
    expect(build({ acceptedLinks: [WITH_BEN, cazIsDan, cazIsCara, withCara] }).accounts).toEqual(asCara);
    // Linked with both, the answer is one of them and the same one in any order.
    expect(build({ acceptedLinks: [WITH_BEN, cazIsCara, cazIsDan, withCara, withDan] }).accounts).toEqual(asCara);
    expect(build({ acceptedLinks: [withDan, withCara, cazIsDan, cazIsCara, WITH_BEN] }).accounts).toEqual(asCara);
  });

  it('keeps the Equivalences of both users that are about Players in the Shared Sessions', () => {
    const equivalences = [match(TOM_S, TOM), { fromPlayerId: CARA.id, toPlayerId: CAZ }];

    expect(build({ equivalences }).equivalences).toEqual(equivalences);
  });

  it('holds nothing about Players the other user never shared', () => {
    const state = build({
      acceptedLinks: [WITH_BEN, makeLink([USER, CARA.id], [CARA_USER, 301]), makeLink([BEN_USER, TOMMY], [CARA_USER, 302])],
      equivalences: [match(TOMMY, TOM), { fromPlayerId: CARA.id, toPlayerId: TOMMY }],
    });

    expect(state.accounts).toEqual([]);
    expect(state.equivalences).toEqual([]);
  });
});
