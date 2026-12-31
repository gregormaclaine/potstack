import { getSessionPredominantGroups } from '@/lib/breakdowns';
import { compareSessionsOldestFirst } from '@/lib/session-order';
import type { PokerEvent, UnifiedSession } from '@/types';

const PAGE_SIZE = 20;

/** Stands for "Ungrouped" among the Player Group ids in the URL. */
export const UNGROUPED_PARAM = 'ungrouped';

/** Most characters shown in a search snippet. */
const SNIPPET_LENGTH = 140;
/** Most characters shown before the first match when a snippet is cut. */
const SNIPPET_LEAD = 40;

/** Query parameters as Next.js hands them to a page once `searchParams` resolves. */
export type SessionQueryParams = Record<string, string | string[] | undefined>;

/**
 * Validated state of the sessions page, as read from its URL.
 *
 * Every field except `page` is a filter, and is left undefined when it is not narrowing the list.
 */
export interface SessionCriteria {
  /** 1-based page requested. May lie beyond the end of the list. */
  page: number;
  /** Words that must all appear in the Notes or location. Trimmed, never empty. */
  text?: string;
  /** The user's Players who must all have played. No duplicates, never empty. */
  playerIds?: number[];
  /** Player Groups of which any must be a Predominant Group of the session, null being "Ungrouped". Never empty. */
  playerGroupIds?: (number | null)[];
  /** The Event whose date range sessions must fall within. */
  eventId?: number;
  /** First day to include, as `YYYY-MM-DD`. */
  from?: string;
  /** Last day to include, as `YYYY-MM-DD`. */
  to?: string;
}

/**
 * One indivisible piece of the sessions list: an Event with every Session that falls inside it, or a
 * Session standing alone.
 */
export type SessionBlock =
  | { kind: 'event'; event: PokerEvent; sessions: UnifiedSession[] }
  | { kind: 'session'; session: UnifiedSession };

export interface SessionListResult {
  /**
   * The blocks on the resolved page, in display order. A block is never divided between pages, so a page
   * can run past the usual number of Sessions to finish an Event.
   */
  blocks: SessionBlock[];
  /** Sessions passing every active filter, across all pages. */
  matchCount: number;
  /** All of the user's sessions, Owned and Shared, whether or not they match. */
  totalCount: number;
  /** The user's combined profit over every match, across all pages. */
  netProfit: number;
  /** 1-based page actually shown: the requested page, or the last one if that is beyond the end. */
  page: number;
  /** Always at least 1, even when there is nothing to show. */
  totalPages: number;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parsePage(value: string | undefined): number {
  return value !== undefined && /^\d+$/.test(value) ? Math.max(1, Number(value)) : 1;
}

function parseKnownId(value: string | undefined, known: { id: number }[]): number | undefined {
  if (value === undefined || !/^\d+$/.test(value)) return undefined;
  return known.find(({ id }) => id === Number(value))?.id;
}

/** Reads a comma-separated list, dropping repeats and items `parseItem` rejects. Undefined when nothing is left. */
function parseList<T>(value: string | undefined, parseItem: (item: string) => T | undefined): T[] | undefined {
  const items = (value ?? '').split(',').flatMap(item => {
    const parsed = parseItem(item);
    return parsed === undefined ? [] : [parsed];
  });
  return items.length > 0 ? [...new Set(items)] : undefined;
}

/**
 * Accepts only a real calendar day written as `YYYY-MM-DD`. A year with a leading zero is one still being
 * typed, as a date input passes through 0002, 0020 and 0202 on the way to 2026.
 */
export function parseDay(value: string | undefined): string | undefined {
  if (value === undefined || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return undefined;
  // Days such as 30 February roll over into the next month rather than being invalid.
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : undefined;
}

/** The user's own records that a URL may name. Ids of anything else are dropped. */
export interface KnownFilterOptions {
  players?: { id: number }[];
  events?: { id: number }[];
  playerGroups?: { id: number }[];
}

/** Reads the criteria from the URL. Malformed values and unknown ids are dropped, never thrown on. */
export function parseSessionCriteria(params: SessionQueryParams, known: KnownFilterOptions = {}): SessionCriteria {
  return {
    page: parsePage(firstValue(params.page)),
    text: firstValue(params.q)?.trim() || undefined,
    playerIds: parseList(firstValue(params.players), item => parseKnownId(item, known.players ?? [])),
    playerGroupIds: parseList(firstValue(params.playerGroups), item =>
      item === UNGROUPED_PARAM ? null : parseKnownId(item, known.playerGroups ?? []),
    ),
    eventId: parseKnownId(firstValue(params.event), known.events ?? []),
    from: parseDay(firstValue(params.from)),
    to: parseDay(firstValue(params.to)),
  };
}

/** The sessions page URL holding these criteria. The inverse of `parseSessionCriteria`. */
export function sessionsHref(criteria: SessionCriteria): string {
  const params = new URLSearchParams();
  if (criteria.text !== undefined) params.set('q', criteria.text);
  if (criteria.playerIds !== undefined) params.set('players', criteria.playerIds.join(','));
  if (criteria.playerGroupIds !== undefined) {
    params.set('playerGroups', criteria.playerGroupIds.map(id => id ?? UNGROUPED_PARAM).join(','));
  }
  if (criteria.eventId !== undefined) params.set('event', String(criteria.eventId));
  if (criteria.from !== undefined) params.set('from', criteria.from);
  if (criteria.to !== undefined) params.set('to', criteria.to);
  if (criteria.page > 1) params.set('page', String(criteria.page));

  const query = params.toString();
  return query ? `/sessions?${query}` : '/sessions';
}

/** Whether anything is narrowing the list. The page number alone does not. */
export function hasActiveFilters(criteria: SessionCriteria): boolean {
  return Object.entries(criteria).some(([field, value]) => field !== 'page' && value !== undefined);
}

function byNewestFirst(a: UnifiedSession, b: UnifiedSession): number {
  return compareSessionsOldestFirst(b, a);
}

/**
 * Lower-cases one character at a time, so that a folded text can be lined up with its original even
 * where lower-casing changes the length.
 */
function foldCase(text: string): string {
  return Array.from(text, character => character.toLowerCase()).join('');
}

function searchWords(text: string): string[] {
  return foldCase(text).split(/\s+/).filter(Boolean);
}

function matchesText(session: UnifiedSession, text: string): boolean {
  const fields = [session.notes, session.location].map(field => foldCase(field ?? ''));
  return searchWords(text).every(word => fields.some(field => field.includes(word)));
}

export interface SearchSnippetPart {
  text: string;
  matched: boolean;
}

/** An excerpt of one field of a session, showing why it matched a free-text search. */
export interface SearchSnippet {
  field: 'notes' | 'location';
  /** Consecutive pieces of the user's own text. Plain text, never markup. */
  parts: SearchSnippetPart[];
  /** Whether text was left out before or after the excerpt. */
  cutBefore: boolean;
  cutAfter: boolean;
}

/** For each character, whether it is part of any occurrence of any word. */
function markMatches(characters: string[], words: string[]): boolean[] {
  const folded = characters.map(foldCase);
  const haystack = folded.join('');
  // The character each position of the folded text came from.
  const origins = folded.flatMap((character, i) => Array.from({ length: character.length }, () => i));
  const matched = characters.map(() => false);

  for (const word of words) {
    for (let at = haystack.indexOf(word); at !== -1; at = haystack.indexOf(word, at + 1)) {
      matched.fill(true, origins[at], origins[at + word.length - 1] + 1);
    }
  }
  return matched;
}

/** The range to excerpt around the first match, cut between words where there is a space to cut at. */
function snippetWindow(characters: string[], firstMatch: number): { start: number; end: number } {
  const length = characters.length;
  const isSpace = (character: string) => /\s/.test(character);

  let start = Math.max(0, Math.min(firstMatch - SNIPPET_LEAD, length - SNIPPET_LENGTH));
  let end = Math.min(length, start + SNIPPET_LENGTH);

  if (start > 0) {
    const space = characters.findIndex((character, i) => i >= start && i < firstMatch && isSpace(character));
    if (space !== -1) start = space + 1;
  }
  if (end < length) {
    const space = characters.findLastIndex((character, i) => i <= end && i > firstMatch && isSpace(character));
    if (space !== -1) end = space;
  }
  return { start, end };
}

function toParts(characters: string[], matched: boolean[]): SearchSnippetPart[] {
  const parts: SearchSnippetPart[] = [];
  characters.forEach((character, i) => {
    const last = parts.at(-1);
    if (last?.matched === matched[i]) last.text += character;
    else parts.push({ text: character, matched: matched[i] });
  });
  return parts;
}

/** Excerpts of the Notes and location that contain any of the searched words, Notes first. */
export function getSearchSnippets(session: UnifiedSession, text: string): SearchSnippet[] {
  const words = searchWords(text);

  return (['notes', 'location'] as const).flatMap(field => {
    const characters = Array.from(session[field]?.trim() ?? '');
    const matched = markMatches(characters, words);
    const firstMatch = matched.indexOf(true);
    if (firstMatch === -1) return [];

    const { start, end } = snippetWindow(characters, firstMatch);
    return [
      {
        field,
        parts: toParts(characters.slice(start, end), matched.slice(start, end)),
        cutBefore: start > 0,
        cutAfter: end < characters.length,
      },
    ];
  });
}

/** Session and Event dates are calendar days held as midnight UTC. As `YYYY-MM-DD` they compare in date order. */
function dayOf(date: string): string {
  return date.slice(0, 10);
}

/** Whether a session's date falls inside an Event, first and last days included. */
export function isInEvent(session: UnifiedSession, event: PokerEvent): boolean {
  const day = dayOf(session.date);
  return day >= dayOf(event.startDate) && day <= dayOf(event.endDate);
}

/** A recorder's Player with no mapping to one of the user's has a null `playerId`, so never counts. */
function matchesPlayers(session: UnifiedSession, playerIds: number[]): boolean {
  return playerIds.every(id => session.players.some(player => player.playerId === id));
}

/** Uses the rule behind the chips in the list, so that every match shows a chip for a selected Player Group. */
function matchesPlayerGroups(session: UnifiedSession, playerGroupIds: (number | null)[]): boolean {
  return getSessionPredominantGroups(session.players).some(group => playerGroupIds.includes(group.id));
}

/** Whether a session passes every active filter. */
function matchesFilters(session: UnifiedSession, criteria: SessionCriteria, events: PokerEvent[]): boolean {
  if (criteria.text !== undefined && !matchesText(session, criteria.text)) return false;
  if (criteria.playerIds !== undefined && !matchesPlayers(session, criteria.playerIds)) return false;
  if (criteria.playerGroupIds !== undefined && !matchesPlayerGroups(session, criteria.playerGroupIds)) return false;
  if (criteria.eventId !== undefined && !events.some(e => e.id === criteria.eventId && isInEvent(session, e))) {
    return false;
  }
  if (criteria.from !== undefined && dayOf(session.date) < criteria.from) return false;
  if (criteria.to !== undefined && dayOf(session.date) > criteria.to) return false;
  return true;
}

function blockSize(block: SessionBlock): number {
  return block.kind === 'event' ? block.sessions.length : 1;
}

/**
 * Gathers Sessions, already newest first, under the Events they fall inside. A Session inside several
 * Events goes to the one starting latest. An Event block sits where its start date falls among the
 * Sessions left standing alone.
 */
function toBlocks(ordered: UnifiedSession[], events: PokerEvent[]): SessionBlock[] {
  const latestStartFirst = [...events].sort(
    (a, b) => dayOf(b.startDate).localeCompare(dayOf(a.startDate)) || b.id - a.id,
  );
  const eventBlocks = new Map<number, SessionBlock & { kind: 'event' }>();
  const placed: { day: string; block: SessionBlock }[] = [];

  for (const session of ordered) {
    const event = latestStartFirst.find(e => isInEvent(session, e));
    if (!event) {
      placed.push({ day: dayOf(session.date), block: { kind: 'session', session } });
      continue;
    }
    let block = eventBlocks.get(event.id);
    if (!block) {
      block = { kind: 'event', event, sessions: [] };
      eventBlocks.set(event.id, block);
      placed.push({ day: dayOf(event.startDate), block });
    }
    block.sessions.push(session);
  }

  // The sort is stable, so Sessions standing alone on the same day keep their order.
  return placed.sort((a, b) => b.day.localeCompare(a.day)).map(({ block }) => block);
}

/** Fills each page with whole blocks until it holds a page's worth of Sessions. Always at least one page. */
function toPages(blocks: SessionBlock[]): SessionBlock[][] {
  const pages: SessionBlock[][] = [[]];
  let sessionsOnPage = 0;

  for (const block of blocks) {
    if (sessionsOnPage >= PAGE_SIZE) {
      pages.push([]);
      sessionsOnPage = 0;
    }
    pages[pages.length - 1].push(block);
    sessionsOnPage += blockSize(block);
  }
  return pages;
}

/**
 * Filters and orders the user's full list of sessions, sums up the matches, and picks out the page the
 * criteria ask for. Only an unfiltered list is gathered into Events: with a filter active every Session
 * stands alone.
 */
export function listSessions(
  sessions: UnifiedSession[],
  criteria: SessionCriteria,
  events: PokerEvent[] = [],
): SessionListResult {
  const ordered = sessions.filter(s => matchesFilters(s, criteria, events)).sort(byNewestFirst);
  const pages = toPages(toBlocks(ordered, hasActiveFilters(criteria) ? [] : events));
  const page = Math.min(criteria.page, pages.length);

  return {
    blocks: pages[page - 1],
    matchCount: ordered.length,
    totalCount: sessions.length,
    netProfit: ordered.reduce((sum, s) => sum + s.profit, 0),
    page,
    totalPages: pages.length,
  };
}
