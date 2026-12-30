import { describe, expect, it } from 'vitest';
import { buildPlayingGraph } from '@/lib/playing-graph';
import type {
  PlayingGraphOptions,
  PlayingGraphPayload,
  PlayingGraphRows,
  PlayerLinkRow,
  PlayerLinkStatus,
} from '@/lib/playing-graph';

const makeUser = (id: number, username: string) => ({ id, username });

const makePlayer = (id: number, userId: number, name: string) => ({ id, userId, name });

/** `ownerPlayerId` stands for `linkedUserId`; `linkedPlayerId` stands for `ownerUserId`. */
const makeLink = (
  ownerUserId: number,
  ownerPlayerId: number,
  linkedUserId: number,
  linkedPlayerId: number | null,
  status: PlayerLinkStatus = 'ACCEPTED',
): PlayerLinkRow => ({ ownerUserId, ownerPlayerId, linkedUserId, linkedPlayerId, status });

const makeEquivalence = (fromPlayerId: number, toPlayerId: number) => ({ fromPlayerId, toPlayerId });

const makeSession = (id: number, userId: number, playerIds: number[]) => ({
  id,
  userId,
  date: new Date('2025-06-01T00:00:00.000Z'),
  playerIds,
});

const makeRows = (rows: Partial<PlayingGraphRows>): PlayingGraphRows => ({
  users: [],
  players: [],
  playerLinks: [],
  playerEquivalences: [],
  sessions: [],
  ...rows,
});

/** Every pair of People who share a Session counts, unless a test is about the minimum. */
const build = (rows: Partial<PlayingGraphRows>, options: PlayingGraphOptions = { minSharedSessions: 1 }) =>
  buildPlayingGraph(makeRows(rows), options);

const edgeList = (payload: PlayingGraphPayload) =>
  payload.edges.map((e) => `${e.source}~${e.target}:${e.sharedSessions}`);

const personById = (payload: PlayingGraphPayload, id: string) => {
  const person = payload.people.find((p) => p.id === id);
  if (!person) throw new Error(`No Person ${id} in ${payload.people.map((p) => p.id).join(', ')}`);
  return person;
};

const ANNA = makeUser(1, 'anna');
const BEN = makeUser(2, 'ben');
const CARA = makeUser(3, 'cara');

describe('attendance', () => {
  it('joins the recorder of a Session to each of its Players', () => {
    const payload = build({
      users: [ANNA],
      players: [makePlayer(10, 1, 'Dave')],
      sessions: [makeSession(100, 1, [10])],
    });

    expect(edgeList(payload)).toEqual(['user-1~player-10:1']);
    expect(payload.people).toEqual([
      expect.objectContaining({ id: 'user-1', userId: 1, label: 'anna' }),
      expect.objectContaining({ id: 'player-10', userId: null, label: 'Dave' }),
    ]);
  });

  it('counts the recorder as an attendee, and makes no edge for a Session with no Players', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave')],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 2, [])],
    });

    expect(edgeList(payload)).toEqual(['user-1~player-10:1']);
    expect(personById(payload, 'user-1').sessionsAttended).toBe(1);
  });

  it('counts a Person once when two Players in one Session resolve to them', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'David'), makePlayer(20, 2, 'Dave')],
      playerEquivalences: [makeEquivalence(10, 20), makeEquivalence(11, 20)],
      sessions: [makeSession(100, 1, [10, 11])],
    });

    expect(edgeList(payload)).toEqual(['user-1~player-10:1']);
    expect(personById(payload, 'player-10').sessionsAttended).toBe(1);
  });

  it('counts a Session once however many times it is supplied', () => {
    const shared = makeSession(100, 1, [10]);
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny'), makePlayer(20, 2, 'Ann')],
      playerLinks: [makeLink(1, 10, 2, 20)],
      sessions: [shared, { ...shared }],
    });

    expect(edgeList(payload)).toEqual(['user-1~user-2:1']);
    expect(personById(payload, 'user-2').sessionsAttended).toBe(1);
  });

  it('counts a Session for a user who appears in it as a linked Player (bug 7)', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny'), makePlayer(11, 1, 'Dave'), makePlayer(20, 2, 'Ann')],
      playerLinks: [makeLink(1, 10, 2, 20)],
      sessions: [makeSession(100, 1, [10, 11])],
    });

    expect(personById(payload, 'user-2')).toMatchObject({ sessionsAttended: 1, peopleSatWith: 2 });
    expect(edgeList(payload)).toContain('user-2~player-11:1');
  });
});

describe('edges', () => {
  /** Anna records; her Players 10 and 11 stand for Ben and Cara, who have no Player Link to each other. */
  const annasTable = {
    users: [ANNA, BEN, CARA],
    players: [
      makePlayer(10, 1, 'Benny'),
      makePlayer(11, 1, 'Caz'),
      makePlayer(20, 2, 'Ann'),
      makePlayer(30, 3, 'Ann'),
    ],
    playerLinks: [makeLink(1, 10, 2, 20), makeLink(3, 30, 1, 11)],
  };

  it('joins two users who played together even with no Player Link between them (bug 1)', () => {
    const payload = build({ ...annasTable, sessions: [makeSession(100, 1, [10, 11])] });

    expect(edgeList(payload)).toContain('user-2~user-3:1');
  });

  it('weights an edge by the Sessions shared, with no Session Invite involved (bug 2)', () => {
    const payload = build({
      ...annasTable,
      sessions: [makeSession(100, 1, [10]), makeSession(101, 1, [10]), makeSession(102, 1, [10])],
    });

    expect(edgeList(payload)).toEqual(['user-1~user-2:3']);
  });

  it('adds weight across Sessions for the same pair and never across different pairs (bug 6)', () => {
    const payload = build({
      ...annasTable,
      sessions: [
        makeSession(100, 1, [10]),
        makeSession(101, 1, [10]),
        makeSession(102, 1, [11]),
        makeSession(103, 1, [10, 11]),
      ],
    });

    expect(edgeList(payload)).toEqual(['user-1~user-2:3', 'user-1~user-3:2', 'user-2~user-3:1']);
  });

  it('applies the minimum after merging, so a Person seen once each by three users counts three times (bug 4)', () => {
    const DAN = makeUser(4, 'dan');
    // Dan sits at every table as a linked Player; "Eve" is a different Player for each recorder.
    const payload = build(
      {
        users: [ANNA, BEN, CARA, DAN],
        players: [
          makePlayer(10, 1, 'Dan'),
          makePlayer(11, 1, 'Eve'),
          makePlayer(20, 2, 'Dan'),
          makePlayer(21, 2, 'Eve'),
          makePlayer(30, 3, 'Dan'),
          makePlayer(31, 3, 'Eve'),
          makePlayer(40, 4, 'Anna'),
          makePlayer(41, 4, 'Ben'),
          makePlayer(42, 4, 'Cara'),
        ],
        playerLinks: [makeLink(1, 10, 4, 40), makeLink(2, 20, 4, 41), makeLink(3, 30, 4, 42)],
        playerEquivalences: [makeEquivalence(11, 21), makeEquivalence(21, 31)],
        sessions: [makeSession(100, 1, [10, 11]), makeSession(101, 2, [20, 21]), makeSession(102, 3, [30, 31])],
      },
      { minSharedSessions: 3 },
    );

    expect(edgeList(payload)).toEqual(['user-4~player-11:3']);
  });
});

describe('the minimum shared Sessions', () => {
  const rows = {
    users: [ANNA],
    players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Eve'), makePlayer(12, 1, 'Fay')],
    sessions: [makeSession(100, 1, [10, 11]), makeSession(101, 1, [10, 12]), makeSession(102, 1, [10])],
  };

  it('prunes lighter edges, then removes People left with no edge', () => {
    const payload = build(rows, { minSharedSessions: 3 });

    expect(edgeList(payload)).toEqual(['user-1~player-10:3']);
    expect(payload.people.map((p) => p.id)).toEqual(['user-1', 'player-10']);
  });

  it('defaults to 2', () => {
    const payload = buildPlayingGraph(makeRows(rows));

    expect(edgeList(payload)).toEqual(['user-1~player-10:3']);
    expect(payload.minSharedSessions).toBe(2);
  });

  it('leaves "people sat with" and Sessions Attended untouched', () => {
    const payload = build(rows, { minSharedSessions: 3 });

    expect(personById(payload, 'user-1')).toMatchObject({ peopleSatWith: 3, sessionsAttended: 3 });
    expect(personById(payload, 'player-10')).toMatchObject({ peopleSatWith: 3, sessionsAttended: 3 });
  });
});

describe('per-person figures', () => {
  it('counts distinct People sat with, not Players', () => {
    // Ben's Player 20 and Anna's Player 10 are the same Dave; Anna meets him at her own table and at Ben's.
    const payload = build({
      users: [ANNA, BEN],
      players: [
        makePlayer(10, 1, 'Dave'),
        makePlayer(12, 1, 'Benny'),
        makePlayer(20, 2, 'Dave'),
        makePlayer(21, 2, 'Ann'),
      ],
      playerLinks: [makeLink(1, 12, 2, 21)],
      playerEquivalences: [makeEquivalence(20, 10)],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 2, [20, 21])],
    });

    expect(personById(payload, 'user-1').peopleSatWith).toBe(2);
  });

  it('counts the users who hold a Player for each Person', () => {
    const payload = build({
      users: [ANNA, BEN, CARA],
      players: [
        makePlayer(10, 1, 'Dave'),
        makePlayer(11, 1, 'Eve'),
        makePlayer(12, 1, 'Benny'),
        makePlayer(20, 2, 'Dave'),
        makePlayer(21, 2, 'Ann'),
      ],
      playerLinks: [makeLink(1, 12, 2, 21)],
      playerEquivalences: [makeEquivalence(20, 10)],
      sessions: [makeSession(100, 1, [10, 11, 12])],
    });

    expect(personById(payload, 'player-10').knownToUserCount).toBe(2);
    expect(personById(payload, 'player-11').knownToUserCount).toBe(1);
    expect(personById(payload, 'user-2').knownToUserCount).toBe(1);
    expect(personById(payload, 'user-1').knownToUserCount).toBe(1);
  });

  it('lists the users who hold a Player for a Person and the name each uses', () => {
    const payload = build({
      users: [ANNA, BEN, CARA],
      players: [
        makePlayer(10, 1, 'Dave'),
        makePlayer(12, 1, 'Benny'),
        makePlayer(20, 2, 'David'),
        makePlayer(21, 2, 'Ann'),
        makePlayer(30, 3, 'Big Dave'),
        makePlayer(31, 3, 'Davey'),
      ],
      playerLinks: [makeLink(1, 12, 2, 21)],
      playerEquivalences: [makeEquivalence(20, 10), makeEquivalence(30, 10), makeEquivalence(31, 30)],
      sessions: [makeSession(100, 1, [10, 12])],
    });

    expect(personById(payload, 'player-10').heldBy).toEqual([
      { userId: 1, username: 'anna', playerName: 'Dave' },
      { userId: 2, username: 'ben', playerName: 'David' },
      { userId: 3, username: 'cara', playerName: 'Big Dave' },
      { userId: 3, username: 'cara', playerName: 'Davey' },
    ]);
    expect(personById(payload, 'user-2').heldBy).toEqual([
      { userId: 1, username: 'anna', playerName: 'Benny' },
    ]);
    expect(personById(payload, 'user-1').heldBy).toEqual([
      { userId: 2, username: 'ben', playerName: 'Ann' },
    ]);
  });

  it('counts the Players on a user\'s own list, and gives no count to a Person without an account', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [
        makePlayer(10, 1, 'Dave'),
        makePlayer(11, 1, 'Eve'),
        makePlayer(12, 1, 'Benny'),
        makePlayer(13, 1, 'Never played'),
      ],
      playerLinks: [makeLink(1, 12, 2, null)],
      sessions: [makeSession(100, 1, [10, 11, 12])],
    });

    expect(personById(payload, 'user-1').playerCount).toBe(4);
    expect(personById(payload, 'user-2').playerCount).toBe(0);
    expect(personById(payload, 'player-10').playerCount).toBeNull();
  });

  it('counts a Person who Attended as recorder and as a linked Player in Sessions Attended', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny'), makePlayer(11, 1, 'Dave'), makePlayer(20, 2, 'Dave')],
      playerLinks: [makeLink(1, 10, 2, null)],
      sessions: [
        makeSession(100, 1, [10, 11]),
        makeSession(101, 1, [10]),
        makeSession(102, 2, [20]),
        makeSession(103, 1, [11]),
      ],
    });

    expect(personById(payload, 'user-2').sessionsAttended).toBe(3);
    expect(personById(payload, 'user-1').sessionsAttended).toBe(3);
    expect(personById(payload, 'player-11').sessionsAttended).toBe(2);
  });

  describe('top co-attendees', () => {
    const table = {
      users: [ANNA],
      players: [
        makePlayer(10, 1, 'Dave'),
        makePlayer(11, 1, 'Eve'),
        makePlayer(12, 1, 'Finn'),
        makePlayer(13, 1, 'Gia'),
        makePlayer(14, 1, 'Hal'),
        makePlayer(15, 1, 'Ivy'),
        makePlayer(16, 1, 'Jo'),
      ],
      sessions: [
        makeSession(100, 1, [10, 11, 12, 13, 14, 15]),
        makeSession(101, 1, [10, 11, 12, 13, 14]),
        makeSession(102, 1, [10, 11, 12]),
        makeSession(103, 1, [12, 16]),
        makeSession(104, 1, [12]),
      ],
    };

    it('lists the five People a Person shares the most Sessions with, most first', () => {
      const payload = build(table);

      expect(personById(payload, 'user-1').topCoAttendees).toEqual([
        { personId: 'player-12', label: 'Finn', sharedSessions: 5 },
        { personId: 'player-10', label: 'Dave', sharedSessions: 3 },
        { personId: 'player-11', label: 'Eve', sharedSessions: 3 },
        { personId: 'player-13', label: 'Gia', sharedSessions: 2 },
        { personId: 'player-14', label: 'Hal', sharedSessions: 2 },
      ]);
    });

    it('breaks ties in the order of the People, users first', () => {
      const payload = build(table);

      expect(personById(payload, 'player-15').topCoAttendees).toEqual([
        { personId: 'user-1', label: 'anna', sharedSessions: 1 },
        { personId: 'player-10', label: 'Dave', sharedSessions: 1 },
        { personId: 'player-11', label: 'Eve', sharedSessions: 1 },
        { personId: 'player-12', label: 'Finn', sharedSessions: 1 },
        { personId: 'player-13', label: 'Gia', sharedSessions: 1 },
      ]);
    });

    it('keeps co-attendees below the minimum shared Sessions, like people sat with', () => {
      const payload = build(table, { minSharedSessions: 3 });

      expect(payload.people.map((p) => p.id)).toEqual(['user-1', 'player-10', 'player-11', 'player-12']);
      expect(personById(payload, 'player-10').topCoAttendees).toEqual([
        { personId: 'user-1', label: 'anna', sharedSessions: 3 },
        { personId: 'player-11', label: 'Eve', sharedSessions: 3 },
        { personId: 'player-12', label: 'Finn', sharedSessions: 3 },
        { personId: 'player-13', label: 'Gia', sharedSessions: 2 },
        { personId: 'player-14', label: 'Hal', sharedSessions: 2 },
      ]);
    });
  });
});

describe('inactive users', () => {
  it('lists users with no Players and no accepted Player Links, and does not make them nodes', () => {
    const DAN = makeUser(4, 'dan');
    const payload = build({
      users: [DAN, CARA, BEN, ANNA],
      players: [makePlayer(10, 1, 'Benny')],
      // Ben has no Players of his own yet, but a pending request from Anna does not make him active.
      playerLinks: [makeLink(1, 10, 2, null, 'PENDING')],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 3, [])],
    });

    expect(payload.inactiveUsers).toEqual([
      { userId: 2, username: 'ben' },
      { userId: 3, username: 'cara' },
      { userId: 4, username: 'dan' },
    ]);
    expect(payload.people.map((p) => p.id)).toEqual(['user-1', 'player-10']);
  });

  it('does not list a user who is only the far side of an accepted Player Link', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny')],
      playerLinks: [makeLink(1, 10, 2, null)],
    });

    expect(payload.inactiveUsers).toEqual([]);
  });
});

describe('determinism', () => {
  it('returns the same payload whatever order the rows arrive in', () => {
    const rows = makeRows({
      users: [ANNA, BEN, CARA],
      players: [
        makePlayer(10, 1, 'Benny'),
        makePlayer(11, 1, 'Dave'),
        makePlayer(20, 2, 'Ann'),
        makePlayer(21, 2, 'Dave'),
        makePlayer(30, 3, 'Dave'),
      ],
      playerLinks: [makeLink(1, 10, 2, 20)],
      playerEquivalences: [makeEquivalence(11, 21), makeEquivalence(30, 21)],
      sessions: [makeSession(100, 1, [10, 11]), makeSession(101, 2, [20, 21]), makeSession(102, 3, [30])],
    });
    const reversed: PlayingGraphRows = {
      users: [...rows.users].reverse(),
      players: [...rows.players].reverse(),
      playerLinks: [...rows.playerLinks].reverse(),
      playerEquivalences: [...rows.playerEquivalences].reverse(),
      sessions: [...rows.sessions].reverse().map((s) => ({ ...s, playerIds: [...s.playerIds].reverse() })),
    };

    expect(buildPlayingGraph(reversed, { minSharedSessions: 1 })).toEqual(
      buildPlayingGraph(rows, { minSharedSessions: 1 }),
    );
  });
});

describe('resolving Players to People', () => {
  it('resolves the Player on each side of an accepted Player Link to the user on the other side', () => {
    const rows = {
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny'), makePlayer(20, 2, 'Ann')],
      playerLinks: [makeLink(1, 10, 2, 20)],
    };

    const recordedByOwner = build({ ...rows, sessions: [makeSession(100, 1, [10])] });
    const recordedByLinked = build({ ...rows, sessions: [makeSession(100, 2, [20])] });

    expect(edgeList(recordedByOwner)).toEqual(['user-1~user-2:1']);
    expect(edgeList(recordedByLinked)).toEqual(['user-1~user-2:1']);
  });

  it('treats the accepting side of a Player Link the same as the requesting side (bug 3)', () => {
    // Anna is stood for by Ben's Player 20 (accepting side) and Cara's Player 30 (requesting side).
    const payload = build({
      users: [ANNA, BEN, CARA],
      players: [
        makePlayer(10, 1, 'Benny'),
        makePlayer(11, 1, 'Caz'),
        makePlayer(20, 2, 'Ann'),
        makePlayer(30, 3, 'Anna B'),
      ],
      playerLinks: [makeLink(1, 10, 2, 20), makeLink(3, 30, 1, 11)],
      sessions: [makeSession(100, 2, [20]), makeSession(101, 3, [30])],
    });

    expect(edgeList(payload)).toEqual(['user-1~user-2:1', 'user-1~user-3:1']);
    expect(personById(payload, 'user-1').sessionsAttended).toBe(2);
  });

  it('resolves nothing through a pending Player Link', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny')],
      playerLinks: [makeLink(1, 10, 2, null, 'PENDING')],
      sessions: [makeSession(100, 1, [10])],
    });

    expect(edgeList(payload)).toEqual(['user-1~player-10:1']);
  });

  it('never merges Players because their names match', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(20, 2, 'Dave')],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 2, [20])],
    });

    expect(edgeList(payload)).toEqual(['user-1~player-10:1', 'user-2~player-20:1']);
  });

  it('joins two Players into one Person without an account through a Player Equivalence', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(20, 2, 'Dave')],
      playerEquivalences: [makeEquivalence(20, 10)],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 2, [20])],
    });

    expect(edgeList(payload)).toEqual(['user-1~player-10:1', 'user-2~player-10:1']);
    expect(personById(payload, 'player-10')).toMatchObject({ userId: null, sessionsAttended: 2 });
  });

  it('resolves every Player in a chain of equivalences ending at a linked Player to that user', () => {
    const payload = build({
      users: [ANNA, BEN, CARA],
      players: [
        makePlayer(10, 1, 'Benny'),
        makePlayer(20, 2, 'Ann'),
        makePlayer(30, 3, 'Benjamin'),
        makePlayer(31, 3, 'Benj'),
      ],
      playerLinks: [makeLink(1, 10, 2, 20)],
      playerEquivalences: [makeEquivalence(31, 30), makeEquivalence(30, 10)],
      sessions: [makeSession(100, 3, [31])],
    });

    expect(edgeList(payload)).toEqual(['user-2~user-3:1']);
  });

  it('keeps two users separate and reports a conflict when a set of Players would join them (bug 5)', () => {
    const DAN = makeUser(4, 'dan');
    // Anna's Player 10 stands for Ben, Cara's Player 30 stands for Dan, and an equivalence claims 10 is 30.
    const payload = build({
      users: [ANNA, BEN, CARA, DAN],
      players: [
        makePlayer(10, 1, 'Benny'),
        makePlayer(20, 2, 'Ann'),
        makePlayer(30, 3, 'Danny'),
        makePlayer(40, 4, 'Caz'),
      ],
      playerLinks: [makeLink(1, 10, 2, 20), makeLink(3, 30, 4, 40)],
      playerEquivalences: [makeEquivalence(30, 10)],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 3, [30])],
    });

    expect(payload.identityConflicts).toEqual([
      expect.objectContaining({
        accounts: [expect.objectContaining({ userId: 2 }), expect.objectContaining({ userId: 4 })],
        players: [expect.objectContaining({ playerId: 10 }), expect.objectContaining({ playerId: 30 })],
      }),
    ]);
    expect(edgeList(payload)).toEqual(['user-1~user-2:1', 'user-3~user-4:1']);
  });

  it('reports no conflict for clean data', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Benny'), makePlayer(20, 2, 'Ann')],
      playerLinks: [makeLink(1, 10, 2, 20)],
    });

    expect(payload.identityConflicts).toEqual([]);
  });

  it('labels a Person without an account with the most frequent name among their Players', () => {
    const payload = build({
      users: [ANNA, BEN, CARA],
      players: [makePlayer(10, 1, 'David'), makePlayer(20, 2, 'Dave'), makePlayer(30, 3, 'Dave')],
      playerEquivalences: [makeEquivalence(10, 20), makeEquivalence(20, 30)],
      sessions: [makeSession(100, 1, [10])],
    });

    expect(personById(payload, 'player-10').label).toBe('Dave');
  });

  it('breaks a tie for the most frequent name alphabetically', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Zed'), makePlayer(20, 2, 'Abe')],
      playerEquivalences: [makeEquivalence(10, 20)],
      sessions: [makeSession(100, 1, [10])],
    });

    expect(personById(payload, 'player-10').label).toBe('Abe');
  });
});

describe('Playing Clusters', () => {
  /**
   * Anna's table (her Players 10 to 12, three Sessions) and Ben's larger table (his Players 20 to 23,
   * five Sessions), bridged by the single Session Anna recorded with Ben alone.
   */
  const twoTables = makeRows({
    users: [ANNA, BEN],
    players: [
      makePlayer(10, 1, 'Dave'),
      makePlayer(11, 1, 'Eve'),
      makePlayer(12, 1, 'Fay'),
      makePlayer(14, 1, 'Benny'),
      makePlayer(20, 2, 'Gus'),
      makePlayer(21, 2, 'Hal'),
      makePlayer(22, 2, 'Ivy'),
      makePlayer(23, 2, 'Jo'),
      makePlayer(24, 2, 'Ann'),
    ],
    playerLinks: [makeLink(1, 14, 2, 24)],
    sessions: [
      makeSession(100, 1, [10, 11, 12]),
      makeSession(101, 1, [10, 11, 12]),
      makeSession(102, 1, [10, 11, 12]),
      makeSession(110, 2, [20, 21, 22, 23]),
      makeSession(111, 2, [20, 21, 22, 23]),
      makeSession(112, 2, [20, 21, 22, 23]),
      makeSession(113, 2, [20, 21, 22, 23]),
      makeSession(114, 2, [20, 21, 22, 23]),
      makeSession(120, 1, [14]),
    ],
  });

  const membersOf = (payload: PlayingGraphPayload, cluster: number) =>
    payload.people.filter((p) => p.cluster === cluster).map((p) => p.id);

  it('divides two separate tables joined by one weak bridge into two Playing Clusters', () => {
    const payload = buildPlayingGraph(twoTables, { minSharedSessions: 1 });

    expect(edgeList(payload)).toContain('user-1~user-2:1');
    expect(payload.clusters).toHaveLength(2);
    expect(personById(payload, 'user-1').cluster).not.toBe(personById(payload, 'user-2').cluster);
    expect(membersOf(payload, personById(payload, 'user-1').cluster)).toEqual([
      'user-1',
      'player-10',
      'player-11',
      'player-12',
    ]);
    expect(membersOf(payload, personById(payload, 'user-2').cluster)).toEqual([
      'user-2',
      'player-20',
      'player-21',
      'player-22',
      'player-23',
    ]);
  });

  it('numbers the clusters largest first', () => {
    const payload = buildPlayingGraph(twoTables, { minSharedSessions: 1 });

    expect(payload.clusters.map((c) => c.number)).toEqual([1, 2]);
    expect(personById(payload, 'user-2').cluster).toBe(1);
    expect(personById(payload, 'user-1').cluster).toBe(2);
  });

  it('summarises each cluster with its users, its People and the Sessions two or more members shared', () => {
    const payload = buildPlayingGraph(
      {
        ...twoTables,
        sessions: [
          ...twoTables.sessions,
          // Two members of Ben's cluster: counts. Ben alone: does not.
          makeSession(130, 2, [20]),
          makeSession(131, 2, []),
        ],
      },
      { minSharedSessions: 1 },
    );

    // The bridge Session 120 seats one member of each cluster, so it counts for neither.
    expect(payload.clusters).toEqual([
      { number: 1, users: [{ userId: 2, username: 'ben' }], peopleCount: 5, sessionCount: 6 },
      { number: 2, users: [{ userId: 1, username: 'anna' }], peopleCount: 4, sessionCount: 3 },
    ]);
  });

  it('gives identical clusters and numbering whatever order the rows arrive in', () => {
    // A deterministic shuffle: every list reversed, then rotated.
    const shuffle = <T,>(items: T[]): T[] => {
      const reversed = [...items].reverse();
      const cut = Math.floor(reversed.length / 3);
      return [...reversed.slice(cut), ...reversed.slice(0, cut)];
    };
    const shuffled: PlayingGraphRows = {
      users: shuffle(twoTables.users),
      players: shuffle(twoTables.players),
      playerLinks: shuffle(twoTables.playerLinks),
      playerEquivalences: shuffle(twoTables.playerEquivalences),
      sessions: shuffle(twoTables.sessions).map((s) => ({ ...s, playerIds: shuffle(s.playerIds) })),
    };

    const payload = buildPlayingGraph(twoTables, { minSharedSessions: 1 });

    expect(buildPlayingGraph(shuffled, { minSharedSessions: 1 })).toEqual(payload);
    expect(buildPlayingGraph(twoTables, { minSharedSessions: 1 })).toEqual(payload);
  });

  it('puts every Person left on the graph in exactly one cluster, and nobody else in any', () => {
    // At a minimum of 4 only Ben's table survives pruning.
    const payload = buildPlayingGraph(twoTables, { minSharedSessions: 4 });

    expect(payload.people.map((p) => [p.id, p.cluster])).toEqual([
      ['user-2', 1],
      ['player-20', 1],
      ['player-21', 1],
      ['player-22', 1],
      ['player-23', 1],
    ]);
    expect(payload.clusters).toEqual([
      { number: 1, users: [{ userId: 2, username: 'ben' }], peopleCount: 5, sessionCount: 5 },
    ]);
  });

  it('has no clusters when nobody is left on the graph', () => {
    expect(build({ users: [ANNA] }).clusters).toEqual([]);
  });
});

describe('time window', () => {
  const sessionOn = (id: number, userId: number, playerIds: number[], day: string) => ({
    ...makeSession(id, userId, playerIds),
    date: new Date(`${day}T00:00:00.000Z`),
  });
  const earliestDate = new Date('2025-01-01T00:00:00.000Z');

  it('leaves Sessions before the earliest date out of edge weights', () => {
    const payload = build(
      {
        users: [ANNA],
        players: [makePlayer(10, 1, 'Dave')],
        sessions: [
          sessionOn(100, 1, [10], '2024-12-31'),
          sessionOn(101, 1, [10], '2025-01-01'),
          sessionOn(102, 1, [10], '2025-03-01'),
        ],
      },
      { minSharedSessions: 1, earliestDate },
    );

    expect(edgeList(payload)).toEqual(['user-1~player-10:2']);
  });

  it('counts Sessions Attended and people sat with only inside the window', () => {
    const payload = build(
      {
        users: [ANNA],
        players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Erin'), makePlayer(12, 1, 'Finn')],
        sessions: [
          sessionOn(100, 1, [10, 11, 12], '2024-06-01'),
          sessionOn(101, 1, [10, 11], '2024-07-01'),
          sessionOn(102, 1, [10], '2025-02-01'),
          sessionOn(103, 1, [10, 11], '2025-03-01'),
        ],
      },
      { minSharedSessions: 1, earliestDate },
    );

    expect(personById(payload, 'user-1')).toMatchObject({ sessionsAttended: 2, peopleSatWith: 2 });
    expect(personById(payload, 'player-10')).toMatchObject({ sessionsAttended: 2, peopleSatWith: 2 });
    expect(personById(payload, 'player-11')).toMatchObject({ sessionsAttended: 1, peopleSatWith: 2 });
  });

  it('leaves out a Person only seen before the earliest date', () => {
    const payload = build(
      {
        users: [ANNA, BEN],
        players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Erin'), makePlayer(20, 2, 'Gus')],
        sessions: [
          sessionOn(100, 1, [10], '2024-06-01'),
          sessionOn(101, 2, [20], '2024-06-02'),
          sessionOn(102, 1, [11], '2025-02-01'),
        ],
      },
      { minSharedSessions: 1, earliestDate },
    );

    expect(payload.people.map((p) => p.id)).toEqual(['user-1', 'player-11']);
    expect(edgeList(payload)).toEqual(['user-1~player-11:1']);
  });

  it('applies the minimum to the shared Sessions inside the window', () => {
    const payload = build(
      {
        users: [ANNA],
        players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Erin')],
        sessions: [
          sessionOn(100, 1, [10, 11], '2024-06-01'),
          sessionOn(101, 1, [10, 11], '2025-02-01'),
          sessionOn(102, 1, [10], '2025-03-01'),
        ],
      },
      { minSharedSessions: 2, earliestDate },
    );

    expect(edgeList(payload)).toEqual(['user-1~player-10:2']);
    expect(payload.people.map((p) => p.id)).toEqual(['user-1', 'player-10']);
  });

  it('counts every Session when no earliest date is given', () => {
    const payload = build(
      {
        users: [ANNA],
        players: [makePlayer(10, 1, 'Dave')],
        sessions: [sessionOn(100, 1, [10], '2019-01-01'), sessionOn(101, 1, [10], '2025-03-01')],
      },
      { minSharedSessions: 1 },
    );

    expect(edgeList(payload)).toEqual(['user-1~player-10:2']);
  });

  it('clusters and counts cluster Sessions only inside the window', () => {
    const payload = build(
      {
        users: [ANNA, BEN],
        players: [makePlayer(10, 1, 'Dave'), makePlayer(20, 2, 'Gus')],
        sessions: [
          sessionOn(100, 2, [20], '2024-06-01'),
          sessionOn(101, 1, [10], '2024-07-01'),
          sessionOn(102, 1, [10], '2025-02-01'),
        ],
      },
      { minSharedSessions: 1, earliestDate },
    );

    expect(payload.clusters).toEqual([
      { number: 1, users: [{ userId: 1, username: 'anna' }], peopleCount: 2, sessionCount: 1 },
    ]);
  });
});

describe('possible same person', () => {
  it('lists two Players of users who have played together whose names match after trimming and case-folding', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Ben'), makePlayer(20, 2, '  dAVE ')],
      playerLinks: [makeLink(1, 11, 2, null)],
      sessions: [makeSession(100, 1, [10, 11])],
    });

    expect(payload.possibleSamePerson).toEqual([
      {
        players: [
          { playerId: 10, name: 'Dave', holderUserId: 1, holderUsername: 'anna' },
          { playerId: 20, name: '  dAVE ', holderUserId: 2, holderUsername: 'ben' },
        ],
      },
    ]);
  });

  it('leaves out a name match already resolved to one Person', () => {
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Ben'), makePlayer(20, 2, 'Dave')],
      playerLinks: [makeLink(1, 11, 2, null)],
      playerEquivalences: [makeEquivalence(10, 20)],
      sessions: [makeSession(100, 1, [10, 11])],
    });

    expect(payload.possibleSamePerson).toEqual([]);
  });

  it('leaves out a name match between users who have not played together', () => {
    // Anna and Ben each record their own Dave, and neither has Attended a Session with the other.
    const payload = build({
      users: [ANNA, BEN],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(20, 2, 'Dave')],
      sessions: [makeSession(100, 1, [10]), makeSession(101, 2, [20])],
    });

    expect(payload.possibleSamePerson).toEqual([]);
  });

  it('leaves out two Players in the same user\'s list', () => {
    const payload = build({
      users: [ANNA],
      players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'dave')],
      sessions: [makeSession(100, 1, [10, 11])],
    });

    expect(payload.possibleSamePerson).toEqual([]);
  });

  it('leaves out a name match between two Players that stand for two different accounts', () => {
    // Anna's "Sam" is Cara and Ben's "Sam" is Dan: confirmed as different People, so never the same one.
    const DAN = makeUser(4, 'dan');
    const payload = build({
      users: [ANNA, BEN, CARA, DAN],
      players: [makePlayer(10, 1, 'Sam'), makePlayer(11, 1, 'Ben'), makePlayer(20, 2, 'Sam')],
      playerLinks: [makeLink(1, 10, 3, null), makeLink(1, 11, 2, null), makeLink(2, 20, 4, null)],
      sessions: [makeSession(100, 1, [10, 11])],
    });

    expect(payload.possibleSamePerson).toEqual([]);
  });

  it('counts users as having played together whatever the minimum shared Sessions', () => {
    const payload = build(
      {
        users: [ANNA, BEN],
        players: [makePlayer(10, 1, 'Dave'), makePlayer(11, 1, 'Ben'), makePlayer(20, 2, 'Dave')],
        playerLinks: [makeLink(1, 11, 2, null)],
        sessions: [makeSession(100, 1, [10, 11])],
      },
      { minSharedSessions: 5 },
    );

    expect(payload.possibleSamePerson.map((pair) => pair.players.map((p) => p.playerId))).toEqual([[10, 20]]);
  });
});

describe('identity conflicts', () => {
  it('reports every Player in both sets, not only the two on the refused join', () => {
    // Cara's Player 10 stands for Anna and her Player 12 stands for Ben. Equivalences chain 10 to 11 to 12,
    // so 11 joins Anna's set first and the join of 11 and 12 is the one refused.
    const payload = build({
      users: [ANNA, BEN, CARA],
      players: [makePlayer(10, 3, 'Annie'), makePlayer(11, 3, 'A'), makePlayer(12, 3, 'Benny')],
      playerLinks: [makeLink(3, 10, 1, null), makeLink(3, 12, 2, null)],
      playerEquivalences: [makeEquivalence(10, 11), makeEquivalence(11, 12)],
    });

    expect(payload.identityConflicts.map((c) => c.players.map((p) => p.playerId))).toEqual([[10, 11, 12]]);
  });

  it('reports the accounts and the Players involved in a conflict by name', () => {
    const DAN = makeUser(4, 'dan');
    const payload = build({
      users: [ANNA, BEN, CARA, DAN],
      players: [
        makePlayer(10, 1, 'Benny'),
        makePlayer(20, 2, 'Ann'),
        makePlayer(30, 3, 'Danny'),
        makePlayer(40, 4, 'Caz'),
      ],
      playerLinks: [makeLink(1, 10, 2, 20), makeLink(3, 30, 4, 40)],
      playerEquivalences: [makeEquivalence(30, 10)],
    });

    expect(payload.identityConflicts).toEqual([
      {
        accounts: [
          { userId: 2, username: 'ben' },
          { userId: 4, username: 'dan' },
        ],
        players: [
          { playerId: 10, name: 'Benny', holderUserId: 1, holderUsername: 'anna' },
          { playerId: 30, name: 'Danny', holderUserId: 3, holderUsername: 'cara' },
        ],
      },
    ]);
  });
});
