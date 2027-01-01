/**
 * The rules of Matching: saying which of the user's own Players is the same Person as a
 * Player in Shared Sessions from one Player Link. Decisions over plain data, with no database.
 *
 * "The other user" is the one on the far side of the Player Link, who recorded those Shared
 * Sessions. A Match is stored as a Player Equivalence from their Player to the user's own.
 */

/** How an entry of a Shared Session came to be one of the user's own Players. */
export type ResolvedEntry<A, M> = { via: 'playerLink'; player: A } | { via: 'equivalence'; player: M };

/** One Shared Session, as the rules for its entries need it. */
interface SessionToResolve<A, M> {
  /** The other user's Players in the Session, without the user's own entry. */
  fromPlayerIds: number[];
  /** The user's Player for the recorder, or null once the Player Link has been deleted. */
  recorderPlayerId: number | null;
  /** The user's Player this one is through an account, if any. */
  accountFor: (fromPlayerId: number) => A | undefined;
  /** The user's Player this one is Matched to, if any. */
  matchFor: (fromPlayerId: number) => M | undefined;
}

/**
 * Which of the user's own Players each entry of one Shared Session is, keyed by the other
 * user's Player. An entry that is none of them shows as unmatched and is left out.
 *
 * An account wins over a Match. No two entries become the same Player through Matches: when
 * several would, none of them does, and one that is already in the Session through an
 * account or as its recorder keeps its place.
 */
export function resolveSessionEntries<A extends { id: number }, M extends { id: number }>(
  session: SessionToResolve<A, M>,
): Map<number, ResolvedEntry<A, M>> {
  const resolved = new Map<number, ResolvedEntry<A, M>>();
  const taken = new Set<number>();
  if (session.recorderPlayerId !== null) taken.add(session.recorderPlayerId);

  const matched = new Map<number, { fromPlayerId: number; player: M }[]>();
  for (const fromPlayerId of session.fromPlayerIds) {
    const account = session.accountFor(fromPlayerId);
    if (account) {
      resolved.set(fromPlayerId, { via: 'playerLink', player: account });
      taken.add(account.id);
      continue;
    }
    const player = session.matchFor(fromPlayerId);
    if (player) matched.set(player.id, [...(matched.get(player.id) ?? []), { fromPlayerId, player }]);
  }

  for (const [playerId, entries] of matched) {
    if (entries.length > 1 || taken.has(playerId)) continue;
    resolved.set(entries[0].fromPlayerId, { via: 'equivalence', player: entries[0].player });
  }
  return resolved;
}

/** Why a saved Match shows as unmatched in one Shared Session. */
export interface SessionMatchClash<M> {
  /** Who the entry is Matched to. */
  player: M;
  /** Whether that Player is already in the Session, through an account or as its recorder. */
  alreadyPresent: boolean;
  /** The other user's Players in the Session who are Matched to the same Player. */
  alsoMatched: number[];
}

/** The Matches `resolveSessionEntries` leaves unmatched in one Shared Session, keyed by the other user's Player. */
export function sessionMatchClashes<A extends { id: number }, M extends { id: number }>(
  session: SessionToResolve<A, M>,
): Map<number, SessionMatchClash<M>> {
  const resolved = resolveSessionEntries(session);
  const clashing = session.fromPlayerIds.flatMap(fromPlayerId => {
    const player = resolved.has(fromPlayerId) ? undefined : session.matchFor(fromPlayerId);
    return player ? [{ fromPlayerId, player }] : [];
  });
  const present = new Set([...resolved.values()].map(entry => entry.player.id));
  if (session.recorderPlayerId !== null) present.add(session.recorderPlayerId);

  return new Map(
    clashing.map(({ fromPlayerId, player }) => [
      fromPlayerId,
      {
        player,
        alreadyPresent: present.has(player.id),
        alsoMatched: clashing
          .filter(other => other.fromPlayerId !== fromPlayerId && other.player.id === player.id)
          .map(other => other.fromPlayerId),
      },
    ]),
  );
}

/**
 * The two ends of a Player Link as one of its users sees them, given what each user's Player is:
 * `mine` is the user's own Player, standing for the other user, and `theirs` the other user's,
 * standing for the user.
 */
export function sidesOfLink<O, L>(
  link: { ownerUserId: number },
  userId: number,
  ownerPlayer: O,
  linkedPlayer: L,
): { mine: O | L; theirs: O | L } {
  return link.ownerUserId === userId
    ? { mine: ownerPlayer, theirs: linkedPlayer }
    : { mine: linkedPlayer, theirs: ownerPlayer };
}

/** The parts of a Player Link that decide who can Match through it. */
export interface MatchLink {
  status: string;
  ownerUserId: number;
  ownerPlayerId: number;
  linkedUserId: number;
  linkedPlayerId: number | null;
}

export type MatchParties =
  | {
      ok: true;
      otherUserId: number;
      /** The user's own Player standing for the other user. */
      myPlayerForOtherId: number;
      /** The other user's Player standing for the user. */
      otherPlayerForMeId: number;
    }
  | { ok: false; reason: 'link_not_accepted' | 'not_a_party' };

/** Who is who in this Player Link for this user. Either side of an accepted link can Match. */
export function matchParties(link: MatchLink, userId: number): MatchParties {
  const isOwner = link.ownerUserId === userId;
  if (!isOwner && link.linkedUserId !== userId) return { ok: false, reason: 'not_a_party' };
  if (link.status !== 'ACCEPTED' || link.linkedPlayerId === null) return { ok: false, reason: 'link_not_accepted' };

  const { mine, theirs } = sidesOfLink(link, userId, link.ownerPlayerId, link.linkedPlayerId);
  return {
    ok: true,
    otherUserId: isOwner ? link.linkedUserId : link.ownerUserId,
    myPlayerForOtherId: mine,
    otherPlayerForMeId: theirs,
  };
}

export interface MatchPlayer {
  id: number;
  name: string;
}

/**
 * What a user has to Match through one Player Link, as plain rows. It holds no `Date`, so it
 * means the same after a trip through JSON.
 */
export interface MatchState {
  /** Every Player in the user's own list. */
  ownPlayers: MatchPlayer[];
  myPlayerForOtherId: number;
  otherPlayerForMeId: number;
  /** The Shared Sessions the user has through this link now, each with every entry in it. */
  sharedSessions: {
    sessionId: number;
    /** As `toISOString` gives it. */
    date: string;
    /** The user's own entry. */
    ownSessionPlayerId: number;
    entries: { sessionPlayerId: number; playerId: number; playerName: string }[];
  }[];
  /** The other user's Players who are one of the user's own through an account. */
  accounts: { fromPlayerId: number; toPlayerId: number; username: string }[];
  /** Every Player Equivalence of this link, whichever of the two users made it. */
  equivalences: { fromPlayerId: number; toPlayerId: number }[];
}

/** An accepted Player Link of either user, as plain data. */
export interface AcceptedLink {
  ownerUserId: number;
  ownerPlayerId: number;
  ownerUsername: string;
  linkedUserId: number;
  linkedPlayerId: number | null;
  linkedUsername: string;
}

/** Each user this one is linked with, and this one's Player standing for them. */
function accountsOf(userId: number, links: AcceptedLink[]): { userId: number; username: string; playerId: number }[] {
  return links.flatMap(link => {
    if (link.ownerUserId === userId) {
      return [{ userId: link.linkedUserId, username: link.linkedUsername, playerId: link.ownerPlayerId }];
    }
    if (link.linkedUserId === userId && link.linkedPlayerId !== null) {
      return [{ userId: link.ownerUserId, username: link.ownerUsername, playerId: link.linkedPlayerId }];
    }
    return [];
  });
}

/**
 * Which of the user's own Players each Player of another user is through an account, keyed by the
 * other user's Player. One Player can stand for two accounts, one for each side it has in a Player
 * Link, and is resolved if the user is linked with either. The lowest ids decide where there is a
 * choice, so that everything resolving accounts agrees whatever order it reads the links in.
 */
export function resolveAccounts<P extends { id: number }>(
  theirs: { playerId: number; userId: number }[],
  mine: { userId: number; player: P }[],
): Map<number, P> {
  const myPlayers = [...mine].sort((a, b) => a.userId - b.userId || a.player.id - b.player.id);
  const resolved = new Map<number, P>();
  for (const { playerId } of theirs) {
    const accountIds = new Set(theirs.filter(row => row.playerId === playerId).map(row => row.userId));
    const account = myPlayers.find(row => accountIds.has(row.userId));
    if (account) resolved.set(playerId, account.player);
  }
  return resolved;
}

/**
 * Puts together a `MatchState` from stored rows. The user may be sent the result, so it holds
 * nothing about a Player the other user never shared with them.
 */
export function buildMatchState(
  rows: Pick<MatchState, 'ownPlayers' | 'myPlayerForOtherId' | 'otherPlayerForMeId' | 'sharedSessions' | 'equivalences'> & {
    userId: number;
    otherUserId: number;
    /** The accepted Player Links of both users. */
    acceptedLinks: AcceptedLink[];
  },
): MatchState {
  const { ownPlayers, myPlayerForOtherId, otherPlayerForMeId, sharedSessions } = rows;
  const ownIds = new Set(ownPlayers.map(player => player.id));
  const sharedIds = new Set(sharedSessions.flatMap(session => session.entries.map(entry => entry.playerId)));

  const resolvedAccounts = resolveAccounts(
    accountsOf(rows.otherUserId, rows.acceptedLinks).filter(theirs => sharedIds.has(theirs.playerId)),
    accountsOf(rows.userId, rows.acceptedLinks).map(({ userId, playerId, username }) => ({
      userId,
      player: { id: playerId, username },
    })),
  );
  const accounts = [...resolvedAccounts].map(([fromPlayerId, { id, username }]) => ({
    fromPlayerId,
    toPlayerId: id,
    username,
  }));

  const equivalences = rows.equivalences.filter(
    ({ fromPlayerId, toPlayerId }) =>
      (sharedIds.has(fromPlayerId) && ownIds.has(toPlayerId)) || (ownIds.has(fromPlayerId) && sharedIds.has(toPlayerId)),
  );

  return { ownPlayers, myPlayerForOtherId, otherPlayerForMeId, sharedSessions, accounts, equivalences };
}

/** A Player who would be in the same Shared Sessions twice. */
export interface MatchClash {
  /** The other user's Player it clashes with, or the recorder of the Sessions. */
  with: MatchPlayer | 'recorder';
  /** The Shared Sessions it happens in, latest first. */
  sessions: { sessionId: number; date: string }[];
}

/** Why a Player is suggested, strongest first. */
const SUGGESTION_REASONS = ['their_match', 'same_name', 'partial_name'] as const;

/** A Player of the user's who is likely the same Person. Nothing is Matched until the user accepts it. */
export interface MatchSuggestion {
  player: MatchPlayer;
  /**
   * `their_match`: the other user has Matched this Player to theirs. `same_name`: the names are the
   * same, ignoring case. `partial_name`: one name is the start of the other, by whole words.
   */
  reason: (typeof SUGGESTION_REASONS)[number];
}

/** One of the other user's Players in the user's Shared Sessions. */
export type MatchRow = {
  playerId: number;
  playerName: string;
  sessionCount: number;
  latestDate: string;
} & (
  | { status: 'unmatched'; suggestion: MatchSuggestion | null }
  /**
   * `player` is one of the user's own. In a Session where it clashes the entry still shows as
   * unmatched, but the row stays Matched, since the Match holds in every other Session.
   */
  | { status: 'matched'; player: MatchPlayer; clashes: MatchClash[] }
  /** Resolved through an account, so read-only. */
  | { status: 'account'; player: MatchPlayer; username: string; clashes: MatchClash[] }
);

/** One of the other user's Players who can be listed, with the Shared Sessions they are in, latest first. */
interface ListedPlayer extends MatchPlayer {
  sessions: { sessionId: number; date: string }[];
}

/** Who a listed Player is: the id of one of the user's own Players, or the name of one not created yet. */
type TargetKey = number | string;

/** Who each listed Player is, by their id. */
type Targets = Map<number, TargetKey>;

/** The rows of a `MatchState`, arranged for the rules to look things up in. */
interface MatchIndex {
  own: Map<number, MatchPlayer>;
  /** The other user's Players who stand for the user. */
  ownEntryIds: Set<number>;
  listed: Map<number, ListedPlayer>;
  accounts: Map<number, { player: MatchPlayer; username: string }>;
  /** The user's Matches that count: of a listed Player with no account, to a Player of the user's. */
  matches: Map<number, MatchPlayer>;
}

function indexState(state: MatchState): MatchIndex {
  const own = new Map(state.ownPlayers.map(player => [player.id, player]));
  const ownEntryIds = new Set([state.otherPlayerForMeId]);
  for (const session of state.sharedSessions) {
    const ownEntry = session.entries.find(entry => entry.sessionPlayerId === session.ownSessionPlayerId);
    if (ownEntry) ownEntryIds.add(ownEntry.playerId);
  }

  const listed = new Map<number, ListedPlayer>();
  const latestFirst = [...state.sharedSessions].sort((a, b) => compare(b.date, a.date) || b.sessionId - a.sessionId);
  for (const { sessionId, date, entries } of latestFirst) {
    for (const entry of entries) {
      if (ownEntryIds.has(entry.playerId)) continue;
      const player = listed.get(entry.playerId) ?? { id: entry.playerId, name: entry.playerName, sessions: [] };
      player.sessions.push({ sessionId, date });
      listed.set(entry.playerId, player);
    }
  }

  const accounts: MatchIndex['accounts'] = new Map();
  for (const { fromPlayerId, toPlayerId, username } of state.accounts) {
    const player = own.get(toPlayerId);
    if (player && listed.has(fromPlayerId)) accounts.set(fromPlayerId, { player, username });
  }

  const matches: MatchIndex['matches'] = new Map();
  for (const { fromPlayerId, toPlayerId } of state.equivalences) {
    const player = own.get(toPlayerId);
    if (player && listed.has(fromPlayerId) && !accounts.has(fromPlayerId)) matches.set(fromPlayerId, player);
  }

  return { own, ownEntryIds, listed, accounts, matches };
}

/** Who each listed Player is as things stand, through an account or a Match. */
function savedTargets(index: MatchIndex): Targets {
  const targets: Targets = new Map();
  for (const [playerId, { player }] of index.accounts) targets.set(playerId, player.id);
  for (const [playerId, player] of index.matches) targets.set(playerId, player.id);
  return targets;
}

/** Who this Player would sit beside as the same Person, if they were `target` among `targets`. */
function clashesOf(
  player: ListedPlayer,
  target: TargetKey,
  targets: Targets,
  index: MatchIndex,
  myPlayerForOtherId: number,
): MatchClash[] {
  const clashes: MatchClash[] = [];
  if (target === myPlayerForOtherId) clashes.push({ with: 'recorder', sessions: player.sessions });
  for (const other of index.listed.values()) {
    if (other.id === player.id || targets.get(other.id) !== target) continue;
    const sessions = sharedBy(player, other);
    if (sessions.length > 0) clashes.push({ with: { id: other.id, name: other.name }, sessions });
  }
  return clashes;
}

function sharedBy(a: ListedPlayer, b: ListedPlayer): ListedPlayer['sessions'] {
  const sessionIds = new Set(b.sessions.map(session => session.sessionId));
  return a.sessions.filter(session => sessionIds.has(session.sessionId));
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** One changed row of a Save. */
export interface MatchChange {
  /** The other user's Player. */
  fromPlayerId: number;
  /** One of the user's Players, a name for one they may not have yet, or null to remove the Match. */
  target: { playerId: number } | { newName: string } | null;
}

/**
 * Why a changed row is refused.
 *
 * - `repeated`: the same Save changes this Player more than once.
 * - `own_entry`: this Player stands for the user.
 * - `not_shared`: this Player is in none of the user's Shared Sessions through this link.
 * - `has_account`: this Player is already resolved through an account.
 * - `blank_name`: the new name is empty.
 * - `unknown_target`: the target is not one of the user's Players, whether or not it exists.
 * - `recorder`: the target is the user's Player for the other user.
 * - `taken`: the target would be in a Shared Session twice; `clashes` says beside whom.
 */
export type MatchRefusal = { fromPlayerId: number } & (
  | {
      reason:
        | 'repeated'
        | 'own_entry'
        | 'not_shared'
        | 'has_account'
        | 'blank_name'
        | 'unknown_target'
        | 'recorder';
    }
  | { reason: 'taken'; clashes: MatchClash[] }
);

export type MatchPlan =
  | {
      ok: true;
      /** The names of the Players to create, each once. */
      create: string[];
      /** The Matches to create or change. Each `newName` is one of `create`, spelled the same. */
      set: { fromPlayerId: number; target: { playerId: number } | { newName: string } }[];
      /** The other user's Players whose Match to delete. */
      remove: number[];
      counts: { added: number; changed: number; removed: number; created: number };
    }
  | { ok: false; refusals: MatchRefusal[] };

/** A name with the differences that don't make it another name taken out: case and spacing. */
function foldName(name: string): string {
  return name.trim().toLowerCase().split(/\s+/).join(' ');
}

/** What a Save would leave each changed Player as: a target, null for no Match, or why not. */
type ResolvedChange = { fromPlayerId: number } & (
  | { target: TargetKey | null }
  | { refusal: Exclude<MatchRefusal['reason'], 'taken'> }
);

/** Works out each change on its own, before looking at how they sit together. */
function resolveChanges(state: MatchState, index: MatchIndex, changes: MatchChange[]): ResolvedChange[] {
  const times = new Map<number, number>();
  for (const { fromPlayerId } of changes) times.set(fromPlayerId, (times.get(fromPlayerId) ?? 0) + 1);

  // The first spelling of a new name is the one every row with that name gets.
  const newNames = new Map<string, string>();
  const findByName = (name: string): TargetKey => {
    const folded = foldName(name);
    const existing =
      state.ownPlayers.find(player => player.name === name) ??
      state.ownPlayers.find(player => foldName(player.name) === folded);
    if (existing) return existing.id;
    const spelling = newNames.get(folded) ?? name;
    newNames.set(folded, spelling);
    return spelling;
  };

  const resolveOne = ({ fromPlayerId, target }: MatchChange): ResolvedChange => {
    const refuse = (refusal: Exclude<MatchRefusal['reason'], 'taken'>) => ({ fromPlayerId, refusal });
    if ((times.get(fromPlayerId) ?? 0) > 1) return refuse('repeated');
    if (index.ownEntryIds.has(fromPlayerId)) return refuse('own_entry');
    if (!index.listed.has(fromPlayerId)) return refuse('not_shared');
    if (index.accounts.has(fromPlayerId)) return refuse('has_account');
    if (target === null) return { fromPlayerId, target: null };

    if ('newName' in target && target.newName.trim() === '') return refuse('blank_name');
    const resolved = 'newName' in target ? findByName(target.newName.trim()) : target.playerId;
    if (typeof resolved === 'number' && !index.own.has(resolved)) return refuse('unknown_target');
    if (resolved === state.myPlayerForOtherId) return refuse('recorder');
    return { fromPlayerId, target: resolved };
  };

  const unique = new Map(changes.map(change => [change.fromPlayerId, change]));
  return [...unique.values()].map(resolveOne);
}

/** Who each listed Player would be after the changes. A refused one is nobody, so that it refuses no other. */
function targetsAfter(index: MatchIndex, changes: ResolvedChange[]): Targets {
  const targets = savedTargets(index);
  for (const change of changes) {
    if ('refusal' in change) {
      if (!index.accounts.has(change.fromPlayerId)) targets.delete(change.fromPlayerId);
    } else if (change.target === null) targets.delete(change.fromPlayerId);
    else targets.set(change.fromPlayerId, change.target);
  }
  return targets;
}

/**
 * What a Save does, or why it is refused. It takes only the changed rows and looks at how
 * everything would stand after all of them, so two Matches can be swapped. One refused row
 * refuses the whole Save.
 *
 * A clash that is already saved refuses nothing by itself: only the rows being changed are
 * looked at, and one left as it was is no change.
 */
export function planMatches(state: MatchState, changes: MatchChange[]): MatchPlan {
  const index = indexState(state);
  const resolved = resolveChanges(state, index, changes);
  const after = targetsAfter(index, resolved);

  const refusals: MatchRefusal[] = [];
  const plan: Extract<MatchPlan, { ok: true }> = {
    ok: true,
    create: [],
    set: [],
    remove: [],
    counts: { added: 0, changed: 0, removed: 0, created: 0 },
  };

  for (const change of resolved) {
    const { fromPlayerId } = change;
    if ('refusal' in change) {
      refusals.push({ fromPlayerId, reason: change.refusal });
      continue;
    }

    const { target } = change;
    const saved = index.matches.get(fromPlayerId);
    if (target === (saved?.id ?? null)) continue;
    if (target === null) {
      plan.remove.push(fromPlayerId);
      plan.counts.removed++;
      continue;
    }

    const listed = index.listed.get(fromPlayerId);
    const clashes = listed ? clashesOf(listed, target, after, index, state.myPlayerForOtherId) : [];
    if (clashes.length > 0) {
      refusals.push({ fromPlayerId, reason: 'taken', clashes });
      continue;
    }

    if (typeof target === 'string' && !plan.create.includes(target)) {
      plan.create.push(target);
      plan.counts.created++;
    }
    plan.set.push({ fromPlayerId, target: typeof target === 'string' ? { newName: target } : { playerId: target } });
    if (saved) plan.counts.changed++;
    else plan.counts.added++;
  }

  return refusals.length > 0 ? { ok: false, refusals } : plan;
}

/**
 * The most likely Player for one of the other user's: the only one to fit the strongest reason for
 * which a Save allows any. Several fitting it equally are no answer, and a weaker reason doesn't
 * tell them apart, so there is none then.
 */
function likeliestPlayer(
  listed: ListedPlayer,
  state: MatchState,
  isAllowed: (player: MatchPlayer) => boolean,
): MatchSuggestion | null {
  const theirName = foldName(listed.name);
  const theirMatches = new Set(
    state.equivalences.filter(row => row.toPlayerId === listed.id).map(row => row.fromPlayerId),
  );
  const fits: Record<MatchSuggestion['reason'], (player: MatchPlayer) => boolean> = {
    their_match: player => theirMatches.has(player.id),
    same_name: player => foldName(player.name) === theirName,
    partial_name: player => {
      const myName = foldName(player.name);
      return myName.startsWith(`${theirName} `) || theirName.startsWith(`${myName} `);
    },
  };

  for (const reason of SUGGESTION_REASONS) {
    const fitting = state.ownPlayers.filter(fits[reason]);
    if (fitting.some(isAllowed)) return fitting.length === 1 ? { player: fitting[0], reason } : null;
  }
  return null;
}

/**
 * What to suggest for each unmatched Player not in the draft, never what a Save would refuse. Where two can't both be accepted the stronger stays, and neither if they are equal,
 * since choosing would be a guess.
 */
function suggestMatches(state: MatchState, index: MatchIndex, draft: MatchChange[]): Map<number, MatchSuggestion> {
  const after = targetsAfter(index, resolveChanges(state, index, draft));
  const drafted = new Set(draft.map(change => change.fromPlayerId));

  const candidates: { listed: ListedPlayer; suggestion: MatchSuggestion }[] = [];
  for (const listed of index.listed.values()) {
    if (drafted.has(listed.id) || index.accounts.has(listed.id) || index.matches.has(listed.id)) continue;
    const isAllowed = (player: MatchPlayer) =>
      clashesOf(listed, player.id, after, index, state.myPlayerForOtherId).length === 0;
    const suggestion = likeliestPlayer(listed, state, isAllowed);
    if (suggestion) candidates.push({ listed, suggestion });
  }

  const strength = ({ reason }: MatchSuggestion) => SUGGESTION_REASONS.indexOf(reason);
  const offered = candidates.filter(
    ({ listed, suggestion }) =>
      !candidates.some(
        rival =>
          rival.listed.id !== listed.id &&
          rival.suggestion.player.id === suggestion.player.id &&
          strength(rival.suggestion) <= strength(suggestion) &&
          sharedBy(rival.listed, listed).length > 0,
      ),
  );
  return new Map(offered.map(({ listed, suggestion }) => [listed.id, suggestion]));
}

const STATUS_ORDER = { unmatched: 0, matched: 1, account: 2 } as const;

/**
 * The other user's Players to Match: everyone in the user's Shared Sessions through this link
 * apart from the user. Unmatched Players come first, then Matched ones, then those resolved
 * through an account; within each, those in the most Sessions, then the most recently seen.
 *
 * The rows show what is saved. `draft` is the user's unsaved choices, which only the suggestions
 * take into account: accepting them all alongside the draft is never what makes a Save refused.
 * A Player in the draft has no suggestion.
 */
export function listPlayersToMatch(state: MatchState, draft: MatchChange[] = []): MatchRow[] {
  const index = indexState(state);
  const saved = savedTargets(index);
  const suggestions = suggestMatches(state, index, draft);

  const rows = [...index.listed.values()].map((listed): MatchRow => {
    const base = {
      playerId: listed.id,
      playerName: listed.name,
      sessionCount: listed.sessions.length,
      latestDate: listed.sessions[0].date,
    };
    const clashesAs = (player: MatchPlayer) => clashesOf(listed, player.id, saved, index, state.myPlayerForOtherId);

    const account = index.accounts.get(listed.id);
    if (account) return { ...base, status: 'account', ...account, clashes: clashesAs(account.player) };
    const player = index.matches.get(listed.id);
    if (player) return { ...base, status: 'matched', player, clashes: clashesAs(player) };
    return { ...base, status: 'unmatched', suggestion: suggestions.get(listed.id) ?? null };
  });

  return rows.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      b.sessionCount - a.sessionCount ||
      compare(b.latestDate, a.latestDate) ||
      compare(a.playerName, b.playerName) ||
      a.playerId - b.playerId,
  );
}

/**
 * How many of the other user's Players are unmatched, and how many the user has Matched: the
 * number of rows of each kind. A Player resolved through an account is neither.
 */
export function countPlayersToMatch(state: MatchState): { unmatched: number; matched: number } {
  const { listed, accounts, matches } = indexState(state);
  return { unmatched: listed.size - accounts.size - matches.size, matched: matches.size };
}
