import type { PokerEvent, UnifiedSession } from '@/types';

const PAGE_SIZE = 20;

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
  /** The Event whose date range sessions must fall within. */
  eventId?: number;
  /** First day to include, as `YYYY-MM-DD`. */
  from?: string;
  /** Last day to include, as `YYYY-MM-DD`. */
  to?: string;
}

export interface SessionListResult {
  /** The sessions on the resolved page, in display order. */
  sessions: UnifiedSession[];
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

/** Accepts only a real calendar day written as `YYYY-MM-DD`. */
function parseDay(value: string | undefined): string | undefined {
  if (value === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  // Days such as 30 February roll over into the next month rather than being invalid.
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : undefined;
}

/** The user's own records that a URL may name. Ids of anything else are dropped. */
export interface KnownFilterOptions {
  events?: { id: number }[];
}

/** Reads the criteria from the URL. Malformed values and unknown ids are dropped, never thrown on. */
export function parseSessionCriteria(params: SessionQueryParams, known: KnownFilterOptions = {}): SessionCriteria {
  return {
    page: parsePage(firstValue(params.page)),
    text: firstValue(params.q)?.trim() || undefined,
    eventId: parseKnownId(firstValue(params.event), known.events ?? []),
    from: parseDay(firstValue(params.from)),
    to: parseDay(firstValue(params.to)),
  };
}

/** The sessions page URL holding these criteria. The inverse of `parseSessionCriteria`. */
export function sessionsHref(criteria: SessionCriteria): string {
  const params = new URLSearchParams();
  if (criteria.text !== undefined) params.set('q', criteria.text);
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
  return Date.parse(b.date) - Date.parse(a.date) || Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

function matchesText(session: UnifiedSession, text: string): boolean {
  const fields = [session.notes, session.location].map(field => field?.toLowerCase() ?? '');
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every(word => fields.some(field => field.includes(word)));
}

/** Session and Event dates are calendar days held as midnight UTC. As `YYYY-MM-DD` they compare in date order. */
function dayOf(date: string): string {
  return date.slice(0, 10);
}

function matchesEvent(session: UnifiedSession, event: PokerEvent | undefined): boolean {
  if (event === undefined) return false;
  const day = dayOf(session.date);
  return day >= dayOf(event.startDate) && day <= dayOf(event.endDate);
}

/** Whether a session passes every active filter. */
function matchesFilters(session: UnifiedSession, criteria: SessionCriteria, events: PokerEvent[]): boolean {
  if (criteria.text !== undefined && !matchesText(session, criteria.text)) return false;
  if (criteria.eventId !== undefined && !matchesEvent(session, events.find(e => e.id === criteria.eventId))) return false;
  if (criteria.from !== undefined && dayOf(session.date) < criteria.from) return false;
  if (criteria.to !== undefined && dayOf(session.date) > criteria.to) return false;
  return true;
}

/** Filters and orders the user's full list of sessions, sums up the matches, and picks out the page the criteria ask for. */
export function listSessions(
  sessions: UnifiedSession[],
  criteria: SessionCriteria,
  events: PokerEvent[] = [],
): SessionListResult {
  const ordered = sessions.filter(s => matchesFilters(s, criteria, events)).sort(byNewestFirst);
  const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const page = Math.min(criteria.page, totalPages);
  const start = (page - 1) * PAGE_SIZE;

  return {
    sessions: ordered.slice(start, start + PAGE_SIZE),
    matchCount: ordered.length,
    totalCount: sessions.length,
    netProfit: ordered.reduce((sum, s) => sum + s.profit, 0),
    page,
    totalPages,
  };
}
