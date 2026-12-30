import { describe, expect, it } from 'vitest';
import { listSessions, parseSessionCriteria } from '@/lib/session-filtering';
import type { UnifiedSession } from '@/types';

function makeSession(overrides: Partial<UnifiedSession> & { id: number }): UnifiedSession {
  return {
    sessionId: overrides.id,
    source: 'owned',
    date: '2026-01-01T00:00:00.000Z',
    location: null,
    notes: null,
    buyIn: 0,
    cashOut: 0,
    profit: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    players: [],
    ...overrides,
  };
}

describe('ordering', () => {
  it('orders Owned and Shared Sessions together by date, then creation time, newest first', () => {
    const sessions = [
      makeSession({ id: 1, date: '2026-03-01T00:00:00.000Z', createdAt: '2026-03-02T09:00:00.000Z' }),
      makeSession({ id: 2, date: '2026-01-10T00:00:00.000Z', createdAt: '2026-06-01T09:00:00.000Z' }),
      makeSession({
        id: 3,
        source: 'accepted',
        date: '2026-03-01T00:00:00.000Z',
        createdAt: '2026-03-05T09:00:00.000Z',
      }),
      makeSession({
        id: 4,
        source: 'accepted',
        date: '2026-02-01T00:00:00.000Z',
        createdAt: '2026-02-01T09:00:00.000Z',
      }),
    ];

    const result = listSessions(sessions, { page: 1 });

    expect(result.sessions.map(s => s.id)).toEqual([3, 1, 4, 2]);
  });
});

describe('pagination', () => {
  /** 45 sessions, newest first by id, with every third one a Shared Session. */
  const sessions = Array.from({ length: 45 }, (_, i) =>
    makeSession({
      id: i + 1,
      source: i % 3 === 0 ? 'accepted' : 'owned',
      date: new Date(Date.UTC(2026, 0, 100 - i)).toISOString(),
    }),
  );

  it('splits Owned and Shared Sessions into pages of 20, each appearing exactly once', () => {
    const pages = [1, 2, 3].map(page => listSessions(sessions, { page }).sessions.map(s => s.id));

    expect(pages.map(ids => ids.length)).toEqual([20, 20, 5]);
    expect(pages.flat()).toEqual(sessions.map(s => s.id));
  });

  it('counts Owned and Shared Sessions together in the total and the page count', () => {
    expect(listSessions(sessions, { page: 2 })).toMatchObject({ totalCount: 45, page: 2, totalPages: 3 });
    expect(listSessions(sessions.slice(0, 40), { page: 1 })).toMatchObject({ totalCount: 40, totalPages: 2 });
  });

  it('shows the last page when the requested page is beyond the end', () => {
    const result = listSessions(sessions, { page: 99 });

    expect(result.page).toBe(3);
    expect(result.sessions.map(s => s.id)).toEqual([41, 42, 43, 44, 45]);
  });

  it('gives a single empty page when there are no sessions', () => {
    expect(listSessions([], { page: 4 })).toEqual({ sessions: [], totalCount: 0, page: 1, totalPages: 1 });
  });
});

describe('page number in the query parameters', () => {
  it('reads the page from a string value', () => {
    expect(parseSessionCriteria({ page: '3' }).page).toBe(3);
  });

  it('uses the first value when the parameter is repeated', () => {
    expect(parseSessionCriteria({ page: ['2', '5'] }).page).toBe(2);
  });

  it('falls back to the first page when the parameter is missing', () => {
    expect(parseSessionCriteria({}).page).toBe(1);
    expect(parseSessionCriteria({ page: undefined }).page).toBe(1);
    expect(parseSessionCriteria({ page: [] }).page).toBe(1);
  });

  it.each(['', 'abc', '0', '-2', '1.5', '2abc', '1e3', 'Infinity', 'NaN'])(
    'falls back to the first page when the parameter is %j',
    page => {
      expect(parseSessionCriteria({ page }).page).toBe(1);
    },
  );
});
