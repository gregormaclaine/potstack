import type { UnifiedSession } from '@/types';

const PAGE_SIZE = 20;

/** Query parameters as Next.js hands them to a page once `searchParams` resolves. */
export type SessionQueryParams = Record<string, string | string[] | undefined>;

/** Validated state of the sessions page, as read from its URL. */
export interface SessionCriteria {
  /** 1-based page requested. May lie beyond the end of the list. */
  page: number;
}

export interface SessionListResult {
  /** The sessions on the resolved page, in display order. */
  sessions: UnifiedSession[];
  /** All of the user's sessions, Owned and Shared. */
  totalCount: number;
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
  return { page: parsePage(firstValue(params.page)) };
}

function byNewestFirst(a: UnifiedSession, b: UnifiedSession): number {
  return Date.parse(b.date) - Date.parse(a.date) || Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

/** Orders the user's full list of sessions and picks out the page the criteria ask for. */
export function listSessions(sessions: UnifiedSession[], criteria: SessionCriteria): SessionListResult {
  const ordered = [...sessions].sort(byNewestFirst);
  const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const page = Math.min(criteria.page, totalPages);
  const start = (page - 1) * PAGE_SIZE;

  return {
    sessions: ordered.slice(start, start + PAGE_SIZE),
    totalCount: sessions.length,
    page,
    totalPages,
  };
}
