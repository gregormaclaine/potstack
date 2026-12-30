import type { UnifiedSession } from '@/types';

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

/** Reads the criteria from the URL. Malformed values are dropped, never thrown on. */
export function parseSessionCriteria(params: SessionQueryParams): SessionCriteria {
  return {
    page: parsePage(firstValue(params.page)),
    text: firstValue(params.q)?.trim() || undefined,
  };
}

/** The sessions page URL holding these criteria. The inverse of `parseSessionCriteria`. */
export function sessionsHref(criteria: SessionCriteria): string {
  const params = new URLSearchParams();
  if (criteria.text !== undefined) params.set('q', criteria.text);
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

/** Whether a session passes every active filter. */
function matchesFilters(session: UnifiedSession, criteria: SessionCriteria): boolean {
  if (criteria.text !== undefined && !matchesText(session, criteria.text)) return false;
  return true;
}

/** Filters and orders the user's full list of sessions, sums up the matches, and picks out the page the criteria ask for. */
export function listSessions(sessions: UnifiedSession[], criteria: SessionCriteria): SessionListResult {
  const ordered = sessions.filter(s => matchesFilters(s, criteria)).sort(byNewestFirst);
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
