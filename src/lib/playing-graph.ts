/**
 * The Playing Graph: every Player resolved to the Person it stands for, and two People
 * joined when they Attended the same Session.
 *
 * Pure: plain rows and options in, the whole payload for the admin page out. No database,
 * clock or randomness. `buildPlayingGraph` is the only entry point and the only test seam.
 */

import { UndirectedGraph } from "graphology";
import louvain from "graphology-communities-louvain";

export type UserRow = { id: number; username: string };

export type PlayerRow = { id: number; name: string; userId: number };

export type PlayerLinkStatus = "PENDING" | "ACCEPTED" | "REJECTED";

/**
 * `ownerPlayerId` belongs to `ownerUserId` and stands for `linkedUserId`;
 * `linkedPlayerId` belongs to `linkedUserId` and stands for `ownerUserId`.
 * Only rows whose status is ACCEPTED resolve anything.
 */
export type PlayerLinkRow = {
  status: PlayerLinkStatus;
  ownerUserId: number;
  ownerPlayerId: number;
  linkedUserId: number;
  linkedPlayerId: number | null;
};

export type PlayerEquivalenceRow = { fromPlayerId: number; toPlayerId: number };

/** `userId` is the recorder. */
export type SessionRow = { id: number; userId: number; date: Date; playerIds: number[] };

export type PlayingGraphRows = {
  users: UserRow[];
  players: PlayerRow[];
  playerLinks: PlayerLinkRow[];
  playerEquivalences: PlayerEquivalenceRow[];
  sessions: SessionRow[];
};

export type PlayingGraphOptions = {
  /** Edges with fewer shared Sessions are pruned. Defaults to 2. */
  minSharedSessions?: number;
  /**
   * The start of the time window. Sessions dated before it are ignored everywhere; one dated
   * exactly on it counts. Omitted means all time. The caller works it out from the clock.
   */
  earliestDate?: Date;
};

/** A user account, as the payload names one. */
export type PlayingGraphAccountRef = { userId: number; username: string };

export type PlayingGraphPerson = {
  /** `user-<userId>` for a Person with an account, otherwise `player-<their lowest Player id>`. */
  id: string;
  /** Null for a Person without an account. */
  userId: number | null;
  /** The username, or the most frequent name among the Person's Players (ties alphabetical). */
  label: string;
  /** Sessions this Person Attended, as recorder or as a Player. */
  sessionsAttended: number;
  /** Distinct People they ever shared a Session with. Ignores the minimum shared Sessions. */
  peopleSatWith: number;
  /**
   * Users who hold a Player for this Person. The page hides a Person without an account
   * known to fewer than two users unless "show everyone" is on.
   */
  knownToUserCount: number;
  /** The `number` of the Playing Cluster this Person belongs to. */
  cluster: number;
  /** One per Player that stands for this Person, by holder's user id and then Player id. */
  heldBy: PersonHolder[];
  /** For a user, the Players on their own list, whether or not any Attended. Null without an account. */
  playerCount: number | null;
  /**
   * Up to five People they share the most Sessions with, most first. Like `peopleSatWith` it
   * ignores the minimum shared Sessions, so a co-attendee may not be in `people`.
   */
  topCoAttendees: CoAttendee[];
};

export type CoAttendee = { personId: string; label: string; sharedSessions: number };

/** A user who holds a Player for a Person, and the name they gave that Player. */
export type PersonHolder = PlayingGraphAccountRef & { playerName: string };

/** A set of People who Attend Sessions together more than with anyone else, found on the pruned graph. */
export type PlayingCluster = {
  /** 1 for the largest cluster, counting up. The same rows always give the same numbering. */
  number: number;
  /** Its members with an account, lowest user id first. */
  users: PlayingGraphAccountRef[];
  /** Its members, with or without an account. */
  peopleCount: number;
  /** Sessions in which at least two of its members were present. */
  sessionCount: number;
};

export type PlayingGraphEdge = {
  source: string;
  target: string;
  /** Raw count of Sessions both People Attended. */
  sharedSessions: number;
};

/** A Player as the data-quality lists show it: its name and the user who holds it. */
export type PlayingGraphPlayerRef = {
  playerId: number;
  name: string;
  holderUserId: number;
  holderUsername: string;
};

/**
 * A join that would have put two accounts in one Person. It was not applied, so both users
 * remain separate People.
 */
export type IdentityConflict = {
  /** The two accounts, lower user id first. */
  accounts: [PlayingGraphAccountRef, PlayingGraphAccountRef];
  /** Every Player that stood for either account when the join was refused, by Player id. */
  players: PlayingGraphPlayerRef[];
};

/**
 * Two Players that may stand for one Person but are not confirmed to: held by different users
 * who share at least one Session in the window, named alike after trimming and case-folding, and
 * resolved to different People. Reported only, never merged. Lower Player id first.
 */
export type PossibleSamePerson = {
  players: [PlayingGraphPlayerRef, PlayingGraphPlayerRef];
};

export type PlayingGraphPayload = {
  /** The People left on the canvas, users first, in a stable order. */
  people: PlayingGraphPerson[];
  /** One per pair of People, `source` before `target` in the order of `people`. */
  edges: PlayingGraphEdge[];
  /** Largest first. Every Person in `people` belongs to exactly one. */
  clusters: PlayingCluster[];
  /** Users with no Players and no accepted Player Links. Never nodes. */
  inactiveUsers: PlayingGraphAccountRef[];
  identityConflicts: IdentityConflict[];
  /** Ordered by name, then by Player ids. Ignores the minimum shared Sessions. */
  possibleSamePerson: PossibleSamePerson[];
  /** The minimum the edges were pruned with, after defaulting. */
  minSharedSessions: number;
};

export const DEFAULT_MIN_SHARED_SESSIONS = 2;

/** The time windows the page offers. The route turns one into an earliest date. */
export const PLAYING_GRAPH_WINDOWS = ["all", "12m", "90d"] as const;
export type PlayingGraphWindow = (typeof PLAYING_GRAPH_WINDOWS)[number];
export const DEFAULT_PLAYING_GRAPH_WINDOW: PlayingGraphWindow = "all";

/** The window a query string or form control names, or undefined if it names none. */
export function parsePlayingGraphWindow(value: string | null): PlayingGraphWindow | undefined {
  return PLAYING_GRAPH_WINDOWS.find((option) => option === value);
}

const ACCEPTED: PlayerLinkStatus = "ACCEPTED";
const TOP_CO_ATTENDEES = 5;

/** What resolving alone says about a Person. Their attendance figures and cluster come later. */
type Person = Pick<
  PlayingGraphPerson,
  "id" | "userId" | "label" | "knownToUserCount" | "heldBy" | "playerCount"
> & {
  /** Position in the stable order: users by id, then People without an account by lowest Player id. */
  order: number;
};

/** Two People who share at least one Session, `first` before `second` in the stable order. */
type SharedPair = { first: Person; second: Person; sharedSessions: number };

type AttendanceFigures = Pick<PlayingGraphPerson, "sessionsAttended" | "peopleSatWith" | "topCoAttendees">;

const NO_ATTENDANCE: AttendanceFigures = { sessionsAttended: 0, peopleSatWith: 0, topCoAttendees: [] };

type Resolution = {
  /** Every Person, users first, in a stable order. */
  people: Person[];
  personOfUser: Map<number, Person>;
  personOfPlayer: Map<number, Person>;
  /** The Player rows, lowest id first. */
  players: PlayerRow[];
  usernameOf: Map<number, string>;
  inactiveUsers: PlayingGraphAccountRef[];
  identityConflicts: IdentityConflict[];
};

type Attendance = {
  /** Shared Session counts for every pair of People who share at least one. */
  pairs: SharedPair[];
  /** The attendees of each distinct Session. */
  attendeesBySession: Person[][];
  /** Counted before any pruning. A Person who Attended nothing has no entry. */
  figuresOf: Map<Person, AttendanceFigures>;
};

type Clustering = {
  clusters: PlayingCluster[];
  clusterOf: Map<Person, number>;
};

export function buildPlayingGraph(
  rows: PlayingGraphRows,
  options: PlayingGraphOptions = {},
): PlayingGraphPayload {
  const minSharedSessions = options.minSharedSessions ?? DEFAULT_MIN_SHARED_SESSIONS;

  const resolution = resolvePeople(rows);
  const earliest = options.earliestDate?.getTime();
  const sessions =
    earliest === undefined
      ? rows.sessions
      : rows.sessions.filter((session) => session.date.getTime() >= earliest);
  const { pairs, attendeesBySession, figuresOf } = countAttendance(sessions, resolution);

  // Prune light edges first, then drop the People that leaves with no edge.
  const edgePairs = pairs.filter((pair) => pair.sharedSessions >= minSharedSessions);
  const connected = new Set<Person>(edgePairs.flatMap((pair) => [pair.first, pair.second]));
  const people = resolution.people.filter((person) => connected.has(person));

  const { clusters, clusterOf } = findClusters(people, edgePairs, attendeesBySession);

  return {
    people: people.map((person) => ({
      id: person.id,
      userId: person.userId,
      label: person.label,
      ...(figuresOf.get(person) ?? NO_ATTENDANCE),
      knownToUserCount: person.knownToUserCount,
      cluster: clusterOf.get(person) ?? 0,
      heldBy: person.heldBy,
      playerCount: person.playerCount,
    })),
    edges: edgePairs.map((pair) => ({
      source: pair.first.id,
      target: pair.second.id,
      sharedSessions: pair.sharedSessions,
    })),
    clusters,
    inactiveUsers: resolution.inactiveUsers,
    identityConflicts: resolution.identityConflicts,
    possibleSamePerson: findPossibleSamePerson(resolution, pairs),
    minSharedSessions,
  };
}

/** One key per pair of People, whichever way round they are given. */
function pairKey(a: Person, b: Person): string {
  return a.order < b.order ? `${a.order}|${b.order}` : `${b.order}|${a.order}`;
}

const LOUVAIN_SEED = 0x706f6b72;

/** Mulberry32: a small seeded generator, so Louvain's random walk is the same on every run. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Louvain community detection on the pruned, weighted graph. `people` and `pairs` arrive in
 * their stable order and the generator is seeded, so the same rows always give the same clusters.
 */
function findClusters(
  people: Person[],
  pairs: SharedPair[],
  attendeesBySession: Person[][],
): Clustering {
  const graph = new UndirectedGraph<Record<string, never>, { weight: number }>();
  for (const person of people) graph.addNode(person.id);
  for (const pair of pairs) {
    graph.addEdge(pair.first.id, pair.second.id, { weight: pair.sharedSessions });
  }

  const communityOf = louvain(graph, { getEdgeWeight: "weight", rng: seededRandom(LOUVAIN_SEED) });

  const membersOf = new Map<number, Person[]>();
  for (const person of people) {
    const community = communityOf[person.id];
    membersOf.set(community, [...(membersOf.get(community) ?? []), person]);
  }

  const clusters: PlayingCluster[] = [];
  const clusterOf = new Map<Person, number>();
  // Largest first; equal sizes fall back to the earliest member, so numbering never depends on Louvain's labels.
  const ordered = [...membersOf.values()].sort(
    (a, b) => b.length - a.length || a[0].order - b[0].order,
  );
  for (const members of ordered) {
    const number = clusters.length + 1;
    clusters.push({
      number,
      users: members.flatMap((member) =>
        member.userId === null ? [] : [{ userId: member.userId, username: member.label }],
      ),
      peopleCount: members.length,
      sessionCount: 0,
    });
    for (const member of members) clusterOf.set(member, number);
  }

  for (const attendees of attendeesBySession) {
    const membersPresent = new Map<number, number>();
    for (const person of attendees) {
      const number = clusterOf.get(person);
      if (number !== undefined) membersPresent.set(number, (membersPresent.get(number) ?? 0) + 1);
    }
    for (const [number, count] of membersPresent) {
      if (count >= 2) clusters[number - 1].sessionCount += 1;
    }
  }
  return { clusters, clusterOf };
}

/** A join that was refused because it would have put two accounts in one set. */
type RefusedJoin = {
  /** Lower user id first. */
  userIds: [number, number];
  /** Every Player in either set at the time, lowest id first. */
  playerIds: number[];
};

type PersonSets = {
  /** The same value for a user and every Player that stands for them, and for Players that stand for one Person. */
  setOfUser: (userId: number) => string;
  setOfPlayer: (playerId: number) => string;
  refusedJoins: RefusedJoin[];
};

/**
 * Union-find over users and Players. Accepted Player Links are applied before Player
 * Equivalences, each in a sorted order, so the same rows always resolve the same way
 * whatever order they arrive in. `users` and `players` arrive lowest id first.
 */
function joinIntoSets(
  users: UserRow[],
  players: PlayerRow[],
  acceptedLinks: PlayerLinkRow[],
  playerEquivalences: PlayerEquivalenceRow[],
): PersonSets {
  const userKey = (id: number) => `u${id}`;
  const playerKey = (id: number) => `p${id}`;

  const parent = new Map<string, string>();
  /** The account in each set, keyed by the set's root. */
  const userOfRoot = new Map<string, number>();
  for (const user of users) {
    parent.set(userKey(user.id), userKey(user.id));
    userOfRoot.set(userKey(user.id), user.id);
  }
  for (const player of players) parent.set(playerKey(player.id), playerKey(player.id));

  const find = (key: string): string => {
    let root = key;
    for (let next = parent.get(root); next !== undefined && next !== root; next = parent.get(root)) {
      root = next;
    }
    parent.set(key, root);
    return root;
  };

  const refused = new Map<string, { userIds: [number, number]; playerIds: Set<number> }>();

  const join = (a: string, b: string) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return;
    const userA = userOfRoot.get(rootA);
    const userB = userOfRoot.get(rootB);
    if (userA !== undefined && userB !== undefined) {
      const userIds: [number, number] = userA < userB ? [userA, userB] : [userB, userA];
      const key = userIds.join("|");
      const entry = refused.get(key) ?? { userIds, playerIds: new Set<number>() };
      // Every Player in either set, not only the two on this join: the rest are what tie the sets to their accounts.
      for (const player of players) {
        const root = find(playerKey(player.id));
        if (root === rootA || root === rootB) entry.playerIds.add(player.id);
      }
      refused.set(key, entry);
      return;
    }
    // Keep the root that holds the account, if either does.
    if (userB !== undefined) parent.set(rootA, rootB);
    else parent.set(rootB, rootA);
  };

  for (const link of [...acceptedLinks].sort((a, b) => a.ownerPlayerId - b.ownerPlayerId)) {
    join(playerKey(link.ownerPlayerId), userKey(link.linkedUserId));
    if (link.linkedPlayerId !== null) {
      join(playerKey(link.linkedPlayerId), userKey(link.ownerUserId));
    }
  }

  const equivalences = playerEquivalences
    .map((e): [number, number] =>
      e.fromPlayerId < e.toPlayerId ? [e.fromPlayerId, e.toPlayerId] : [e.toPlayerId, e.fromPlayerId],
    )
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [low, high] of equivalences) join(playerKey(low), playerKey(high));

  return {
    setOfUser: (userId) => find(userKey(userId)),
    setOfPlayer: (playerId) => find(playerKey(playerId)),
    refusedJoins: [...refused.values()]
      .map((entry) => ({
        userIds: entry.userIds,
        playerIds: [...entry.playerIds].sort((a, b) => a - b),
      }))
      .sort((a, b) => a.userIds[0] - b.userIds[0] || a.userIds[1] - b.userIds[1]),
  };
}

function newPerson(
  identity: Pick<Person, "id" | "userId" | "label" | "playerCount">,
  order: number,
): Person {
  return { ...identity, knownToUserCount: 0, heldBy: [], order };
}

/** Every Player resolved to the Person it stands for, with what the lists of Players say about each Person. */
function resolvePeople(rows: PlayingGraphRows): Resolution {
  const users = [...rows.users].sort((a, b) => a.id - b.id);
  const players = [...rows.players].sort((a, b) => a.id - b.id);
  const acceptedLinks = rows.playerLinks.filter((link) => link.status === ACCEPTED);
  const usernameOf = new Map(users.map((user) => [user.id, user.username]));

  const sets = joinIntoSets(users, players, acceptedLinks, rows.playerEquivalences);

  const people: Person[] = [];
  const personOfUser = new Map<number, Person>();
  const personOfSet = new Map<string, Person>();
  for (const user of users) {
    const person = newPerson(
      { id: `user-${user.id}`, userId: user.id, label: user.username, playerCount: 0 },
      people.length,
    );
    people.push(person);
    personOfUser.set(user.id, person);
    personOfSet.set(sets.setOfUser(user.id), person);
  }

  const personOfPlayer = new Map<number, Person>();
  const namesOf = new Map<Person, string[]>();
  const holdersOf = new Map<Person, Set<number>>();
  const usersWithPlayers = new Set<number>();
  // Players arrive lowest id first, so a Person without an account is named after their lowest Player.
  for (const player of players) {
    const set = sets.setOfPlayer(player.id);
    let person = personOfSet.get(set);
    if (!person) {
      person = newPerson(
        { id: `player-${player.id}`, userId: null, label: player.name, playerCount: null },
        people.length,
      );
      people.push(person);
      personOfSet.set(set, person);
    }
    personOfPlayer.set(player.id, person);
    namesOf.set(person, [...(namesOf.get(person) ?? []), player.name]);
    holdersOf.set(person, (holdersOf.get(person) ?? new Set<number>()).add(player.userId));
    person.heldBy.push({
      userId: player.userId,
      username: usernameOf.get(player.userId) ?? "",
      playerName: player.name,
    });
    usersWithPlayers.add(player.userId);
    const holder = personOfUser.get(player.userId);
    if (holder && holder.playerCount !== null) holder.playerCount += 1;
  }
  for (const [person, holders] of holdersOf) person.knownToUserCount = holders.size;
  // Players arrived by id and the sort is stable, so one holder's Players stay in id order.
  for (const person of people) person.heldBy.sort((a, b) => a.userId - b.userId);
  for (const [person, names] of namesOf) {
    if (person.userId === null) person.label = mostFrequentName(names);
  }

  const linkedUserIds = new Set(acceptedLinks.flatMap((link) => [link.ownerUserId, link.linkedUserId]));
  const inactiveUsers = users
    .filter((user) => !usersWithPlayers.has(user.id) && !linkedUserIds.has(user.id))
    .map((user) => ({ userId: user.id, username: user.username }));

  return {
    people,
    personOfUser,
    personOfPlayer,
    players,
    usernameOf,
    inactiveUsers,
    identityConflicts: toIdentityConflicts(sets.refusedJoins, players, usernameOf),
  };
}

function toIdentityConflicts(
  refusedJoins: RefusedJoin[],
  players: PlayerRow[],
  usernameOf: Map<number, string>,
): IdentityConflict[] {
  const playerOf = new Map(players.map((player) => [player.id, player]));
  const accountRef = (userId: number): PlayingGraphAccountRef => ({
    userId,
    username: usernameOf.get(userId) ?? "",
  });
  return refusedJoins.map(({ userIds, playerIds }) => ({
    accounts: [accountRef(userIds[0]), accountRef(userIds[1])],
    players: playerIds.flatMap((id) => {
      const player = playerOf.get(id);
      return player ? [toPlayerRef(player, usernameOf)] : [];
    }),
  }));
}

function mostFrequentName(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))[0][0];
}

/**
 * The attendees of a Session are its recorder plus its Players resolved to People, as a set.
 * A Session is identified by its own id, so it counts once however many users accepted it.
 */
function countAttendance(sessions: SessionRow[], resolution: Resolution): Attendance {
  const shared = new Map<string, SharedPair>();
  const sessionsAttended = new Map<Person, number>();
  const seen = new Set<number>();
  const attendeesBySession: Person[][] = [];

  for (const session of sessions) {
    if (seen.has(session.id)) continue;
    seen.add(session.id);

    const present = new Set<Person>();
    const recorder = resolution.personOfUser.get(session.userId);
    if (recorder) present.add(recorder);
    for (const playerId of session.playerIds) {
      const person = resolution.personOfPlayer.get(playerId);
      if (person) present.add(person);
    }

    const attendees = [...present].sort((a, b) => a.order - b.order);
    attendeesBySession.push(attendees);
    for (let i = 0; i < attendees.length; i++) {
      sessionsAttended.set(attendees[i], (sessionsAttended.get(attendees[i]) ?? 0) + 1);
      for (let j = i + 1; j < attendees.length; j++) {
        const key = pairKey(attendees[i], attendees[j]);
        const pair = shared.get(key) ?? { first: attendees[i], second: attendees[j], sharedSessions: 0 };
        pair.sharedSessions += 1;
        shared.set(key, pair);
      }
    }
  }

  const pairs = [...shared.values()].sort(
    (a, b) => a.first.order - b.first.order || a.second.order - b.second.order,
  );

  // Every co-attendee, whatever the minimum, so the figures mean "ever sat with".
  const coAttendeesOf = new Map<Person, { person: Person; sharedSessions: number }[]>();
  const addCoAttendee = (person: Person, other: Person, sharedSessions: number) =>
    coAttendeesOf.set(person, [...(coAttendeesOf.get(person) ?? []), { person: other, sharedSessions }]);
  for (const pair of pairs) {
    addCoAttendee(pair.first, pair.second, pair.sharedSessions);
    addCoAttendee(pair.second, pair.first, pair.sharedSessions);
  }

  const figuresOf = new Map<Person, AttendanceFigures>();
  for (const [person, attended] of sessionsAttended) {
    const coAttendees = coAttendeesOf.get(person) ?? [];
    figuresOf.set(person, {
      sessionsAttended: attended,
      peopleSatWith: coAttendees.length,
      topCoAttendees: [...coAttendees]
        .sort((a, b) => b.sharedSessions - a.sharedSessions || a.person.order - b.person.order)
        .slice(0, TOP_CO_ATTENDEES)
        .map((entry) => ({
          personId: entry.person.id,
          label: entry.person.label,
          sharedSessions: entry.sharedSessions,
        })),
    });
  }
  return { pairs, attendeesBySession, figuresOf };
}

/**
 * Name matches worth an admin's look. Names never resolve anyone, so these are only reported.
 * "Played together" is any shared Session in the window, whatever the minimum the canvas uses.
 * A pair standing for two different accounts is left out: it is confirmed as two People.
 */
function findPossibleSamePerson(resolution: Resolution, pairs: SharedPair[]): PossibleSamePerson[] {
  const playedTogether = new Set(pairs.map((pair) => pairKey(pair.first, pair.second)));

  const byName = new Map<string, PlayerRow[]>();
  for (const player of resolution.players) {
    const name = normaliseName(player.name);
    if (name === "") continue;
    byName.set(name, [...(byName.get(name) ?? []), player]);
  }

  const found: PossibleSamePerson[] = [];
  const names = [...byName.keys()].sort((a, b) => a.localeCompare(b, "en"));
  for (const name of names) {
    const players = byName.get(name) ?? [];
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const [low, high] = [players[i], players[j]];
        if (low.userId === high.userId) continue;
        const lowPerson = resolution.personOfPlayer.get(low.id);
        const highPerson = resolution.personOfPlayer.get(high.id);
        if (lowPerson === highPerson) continue;
        // Two different accounts are confirmed as two People, so they can never be the same one.
        if (lowPerson?.userId != null && highPerson?.userId != null) continue;
        const lowHolder = resolution.personOfUser.get(low.userId);
        const highHolder = resolution.personOfUser.get(high.userId);
        if (!lowHolder || !highHolder) continue;
        if (!playedTogether.has(pairKey(lowHolder, highHolder))) continue;
        found.push({
          players: [toPlayerRef(low, resolution.usernameOf), toPlayerRef(high, resolution.usernameOf)],
        });
      }
    }
  }
  return found;
}

function normaliseName(name: string): string {
  return name.trim().toLowerCase();
}

function toPlayerRef(player: PlayerRow, usernameOf: Map<number, string>): PlayingGraphPlayerRef {
  return {
    playerId: player.id,
    name: player.name,
    holderUserId: player.userId,
    holderUsername: usernameOf.get(player.userId) ?? "",
  };
}
