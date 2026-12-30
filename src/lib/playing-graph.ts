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

/**
 * `ownerPlayerId` belongs to `ownerUserId` and stands for `linkedUserId`;
 * `linkedPlayerId` belongs to `linkedUserId` and stands for `ownerUserId`.
 * Only rows whose status is ACCEPTED resolve anything.
 */
export type PlayerLinkRow = {
  status: string;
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
   * exactly on it counts. Omitted or null means all time. The caller works it out from the clock.
   */
  earliestDate?: Date | null;
};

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
export type PersonHolder = { userId: number; username: string; playerName: string };

/** A group of People who play together, found on the pruned graph. */
export type PlayingCluster = {
  /** 1 for the largest cluster, counting up. The same rows always give the same numbering. */
  number: number;
  /** Its members with an account, lowest user id first. */
  users: { userId: number; username: string }[];
  /** Its members, with or without an account. */
  peopleCount: number;
  /** Sessions in which at least two of its members were present. */
  sessionCount: number;
};

/** A user with no Players and no accepted Player Links. Never a node. */
export type InactiveUser = { userId: number; username: string };

export type PlayingGraphEdge = {
  source: string;
  target: string;
  /** Raw count of Sessions both People Attended. */
  sharedSessions: number;
};


/** A Player as the data-quality lists show it: its name and the user whose list it is in. */
export type PlayingGraphPlayerRef = {
  playerId: number;
  name: string;
  ownerUserId: number;
  ownerUsername: string;
};

/**
 * A join that would have put two accounts in one Person. It was not applied, so both users
 * remain separate People. `playerIds` are the Players whose joins were refused.
 */
export type IdentityConflict = {
  userIds: [number, number];
  playerIds: number[];
  /** The two accounts of `userIds`, with their usernames. */
  accounts: [PlayingGraphAccountRef, PlayingGraphAccountRef];
  /** The Players of `playerIds`, each with its name and owner. */
  players: PlayingGraphPlayerRef[];
};

export type PlayingGraphAccountRef = { userId: number; username: string };

/**
 * Two Players that may stand for one Person but are not confirmed to: owned by different users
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
  inactiveUsers: InactiveUser[];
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

const ACCEPTED = "ACCEPTED";
const TOP_CO_ATTENDEES = 5;

type Person = Omit<PlayingGraphPerson, "cluster"> & { order: number };

type SharedPair = { a: Person; b: Person; sharedSessions: number };

type Resolution = {
  /** Every Person, users first, in a stable order. */
  people: Person[];
  personOfUser: Map<number, Person>;
  personOfPlayer: Map<number, Person>;
  inactiveUsers: InactiveUser[];
  identityConflicts: IdentityConflict[];
};

type Attendance = {
  /** Shared Session counts for every pair of People who share at least one. */
  pairs: SharedPair[];
  /** The attendees of each distinct Session. */
  tables: Person[][];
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
  const { pairs, tables } = countAttendance(sessions, resolution);

  // Prune light edges first, then drop the People that leaves with no edge.
  const kept = pairs.filter((pair) => pair.sharedSessions >= minSharedSessions);
  const connected = new Set<Person>(kept.flatMap((pair) => [pair.a, pair.b]));
  const people = resolution.people.filter((person) => connected.has(person));

  const { clusters, clusterOf } = findClusters(people, kept, tables);

  return {
    people: people.map((person) => toPayloadPerson(person, clusterOf.get(person) ?? 0)),
    edges: kept.map((pair) => ({
      source: pair.a.id,
      target: pair.b.id,
      sharedSessions: pair.sharedSessions,
    })),
    clusters,
    inactiveUsers: resolution.inactiveUsers,
    identityConflicts: resolution.identityConflicts,
    possibleSamePerson: findPossibleSamePerson(rows, resolution, pairs),
    minSharedSessions,
  };
}

function toPayloadPerson(person: Person, cluster: number): PlayingGraphPerson {
  const { order, ...rest } = person;
  void order;
  return { ...rest, cluster };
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
function findClusters(people: Person[], pairs: SharedPair[], tables: Person[][]): Clustering {
  const graph = new UndirectedGraph<Record<string, never>, { weight: number }>();
  for (const person of people) graph.addNode(person.id);
  for (const pair of pairs) graph.addEdge(pair.a.id, pair.b.id, { weight: pair.sharedSessions });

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
    (x, y) => y.length - x.length || x[0].order - y[0].order,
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

  for (const table of tables) {
    const seated = new Map<number, number>();
    for (const person of table) {
      const number = clusterOf.get(person);
      if (number !== undefined) seated.set(number, (seated.get(number) ?? 0) + 1);
    }
    for (const [number, count] of seated) {
      if (count >= 2) clusters[number - 1].sessionCount += 1;
    }
  }
  return { clusters, clusterOf };
}

/**
 * Union-find over users and Players. Accepted Player Links are applied before Player
 * Equivalences, each in a sorted order, so the same rows always resolve the same way
 * whatever order they arrive in.
 */
function resolvePeople(rows: PlayingGraphRows): Resolution {
  const users = [...rows.users].sort((a, b) => a.id - b.id);
  const players = [...rows.players].sort((a, b) => a.id - b.id);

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

  const conflicts = new Map<string, { userIds: [number, number]; playerIds: Set<number> }>();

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
      const conflict = conflicts.get(key) ?? { userIds, playerIds: new Set<number>() };
      // Every Player in either set, not only the two on this join: the rest are what tie the sets to their accounts.
      for (const player of players) {
        const root = find(playerKey(player.id));
        if (root === rootA || root === rootB) conflict.playerIds.add(player.id);
      }
      conflicts.set(key, conflict);
      return;
    }
    // Keep the root that holds the account, if either does.
    if (userB !== undefined) parent.set(rootA, rootB);
    else parent.set(rootB, rootA);
  };

  const linkedUserIds = new Set<number>();
  const links = rows.playerLinks
    .filter((link) => link.status === ACCEPTED)
    .sort((a, b) => a.ownerPlayerId - b.ownerPlayerId);
  for (const link of links) {
    linkedUserIds.add(link.ownerUserId).add(link.linkedUserId);
    join(playerKey(link.ownerPlayerId), userKey(link.linkedUserId));
    if (link.linkedPlayerId !== null) {
      join(playerKey(link.linkedPlayerId), userKey(link.ownerUserId));
    }
  }

  const equivalences = rows.playerEquivalences
    .map((e): [number, number] =>
      e.fromPlayerId < e.toPlayerId ? [e.fromPlayerId, e.toPlayerId] : [e.toPlayerId, e.fromPlayerId],
    )
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [low, high] of equivalences) join(playerKey(low), playerKey(high));

  const people: Person[] = [];
  const personOfUser = new Map<number, Person>();
  const personOfRoot = new Map<string, Person>();
  for (const user of users) {
    const person: Person = {
      id: `user-${user.id}`,
      userId: user.id,
      label: user.username,
      sessionsAttended: 0,
      peopleSatWith: 0,
      knownToUserCount: 0,
      heldBy: [],
      playerCount: 0,
      topCoAttendees: [],
      order: people.length,
    };
    people.push(person);
    personOfUser.set(user.id, person);
    personOfRoot.set(find(userKey(user.id)), person);
  }

  const personOfPlayer = new Map<number, Person>();
  const namesOf = new Map<Person, string[]>();
  const holdersOf = new Map<Person, Set<number>>();
  const usersWithPlayers = new Set<number>();
  const usernameOf = new Map(users.map((user) => [user.id, user.username]));
  // Players arrive lowest id first, so a Person without an account is named after their lowest Player.
  for (const player of players) {
    const root = find(playerKey(player.id));
    let person = personOfRoot.get(root);
    if (!person) {
      person = {
        id: `player-${player.id}`,
        userId: null,
        label: player.name,
        sessionsAttended: 0,
        peopleSatWith: 0,
        knownToUserCount: 0,
        heldBy: [],
        playerCount: null,
        topCoAttendees: [],
        order: people.length,
      };
      people.push(person);
      personOfRoot.set(root, person);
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

  const inactiveUsers = users
    .filter((user) => !usersWithPlayers.has(user.id) && !linkedUserIds.has(user.id))
    .map((user) => ({ userId: user.id, username: user.username }));

  for (const [person, names] of namesOf) {
    if (person.userId === null) person.label = mostFrequentName(names);
  }

  const playerOf = new Map(players.map((player) => [player.id, player]));
  const accountRef = (userId: number): PlayingGraphAccountRef => ({
    userId,
    username: usernameOf.get(userId) ?? "",
  });
  const identityConflicts = [...conflicts.values()]
    .map((conflict) => {
      const playerIds = [...conflict.playerIds].sort((a, b) => a - b);
      return {
        userIds: conflict.userIds,
        playerIds,
        accounts: [accountRef(conflict.userIds[0]), accountRef(conflict.userIds[1])] satisfies [
          PlayingGraphAccountRef,
          PlayingGraphAccountRef,
        ],
        players: playerIds.flatMap((id) => {
          const player = playerOf.get(id);
          return player ? [toPlayerRef(player, usernameOf)] : [];
        }),
      };
    })
    .sort((a, b) => a.userIds[0] - b.userIds[0] || a.userIds[1] - b.userIds[1]);

  return { people, personOfUser, personOfPlayer, inactiveUsers, identityConflicts };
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
  const shared = new Map<string, { a: Person; b: Person; sharedSessions: number }>();
  const seen = new Set<number>();
  const tables: Person[][] = [];

  for (const session of sessions) {
    if (seen.has(session.id)) continue;
    seen.add(session.id);

    const attendees = new Set<Person>();
    const recorder = resolution.personOfUser.get(session.userId);
    if (recorder) attendees.add(recorder);
    for (const playerId of session.playerIds) {
      const person = resolution.personOfPlayer.get(playerId);
      if (person) attendees.add(person);
    }

    const sorted = [...attendees].sort((a, b) => a.order - b.order);
    tables.push(sorted);
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].sessionsAttended += 1;
      for (let j = i + 1; j < sorted.length; j++) {
        const key = `${sorted[i].order}|${sorted[j].order}`;
        const pair = shared.get(key) ?? { a: sorted[i], b: sorted[j], sharedSessions: 0 };
        pair.sharedSessions += 1;
        shared.set(key, pair);
      }
    }
  }

  const pairs = [...shared.values()].sort((x, y) => x.a.order - y.a.order || x.b.order - y.b.order);
  // Counted before any pruning, so the figure means "ever sat with".
  for (const pair of pairs) {
    pair.a.peopleSatWith += 1;
    pair.b.peopleSatWith += 1;
  }

  const companyOf = new Map<Person, { person: Person; sharedSessions: number }[]>();
  const sit = (person: Person, other: Person, sharedSessions: number) =>
    companyOf.set(person, [...(companyOf.get(person) ?? []), { person: other, sharedSessions }]);
  for (const pair of pairs) {
    sit(pair.a, pair.b, pair.sharedSessions);
    sit(pair.b, pair.a, pair.sharedSessions);
  }
  for (const [person, company] of companyOf) {
    person.topCoAttendees = company
      .sort((x, y) => y.sharedSessions - x.sharedSessions || x.person.order - y.person.order)
      .slice(0, TOP_CO_ATTENDEES)
      .map((entry) => ({
        personId: entry.person.id,
        label: entry.person.label,
        sharedSessions: entry.sharedSessions,
      }));
  }
  return { pairs, tables };
}

/**
 * Name matches worth an admin's look. Names never resolve anyone, so these are only reported.
 * "Played together" is any shared Session in the window, whatever the minimum the canvas uses.
 */
function findPossibleSamePerson(
  rows: PlayingGraphRows,
  resolution: Resolution,
  pairs: Attendance["pairs"],
): PossibleSamePerson[] {
  const playedTogether = new Set(pairs.map((pair) => `${pair.a.order}|${pair.b.order}`));
  const usernameOf = new Map(rows.users.map((user) => [user.id, user.username]));

  const byName = new Map<string, PlayerRow[]>();
  for (const player of [...rows.players].sort((a, b) => a.id - b.id)) {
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
        if (resolution.personOfPlayer.get(low.id) === resolution.personOfPlayer.get(high.id)) continue;
        const lowOwner = resolution.personOfUser.get(low.userId);
        const highOwner = resolution.personOfUser.get(high.userId);
        if (!lowOwner || !highOwner) continue;
        const [first, second] = lowOwner.order < highOwner.order ? [lowOwner, highOwner] : [highOwner, lowOwner];
        if (!playedTogether.has(`${first.order}|${second.order}`)) continue;
        found.push({ players: [toPlayerRef(low, usernameOf), toPlayerRef(high, usernameOf)] });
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
    ownerUserId: player.userId,
    ownerUsername: usernameOf.get(player.userId) ?? "",
  };
}
