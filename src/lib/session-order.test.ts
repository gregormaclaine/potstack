import { describe, expect, it } from 'vitest';
import { compareSessionsOldestFirst, findAdjacentSessions, type SessionOrderKey } from './session-order';

function stub(
  source: 'owned' | 'accepted',
  id: number,
  date: string,
  createdAt = '2026-01-01T00:00:00.000Z',
): SessionOrderKey {
  return { id, source, date: new Date(date), createdAt: new Date(createdAt) };
}

const label = (s: SessionOrderKey | null) => (s ? `${s.source}:${s.id}` : null);

describe('findAdjacentSessions', () => {
  it('steps between Owned and Shared Sessions in date order', () => {
    const sessions = [
      stub('owned', 1, '2026-03-01'),
      stub('accepted', 1, '2026-03-02'),
      stub('owned', 2, '2026-03-03'),
    ];

    const fromShared = findAdjacentSessions(sessions, 1, 'accepted');
    expect(label(fromShared.prev)).toBe('owned:1');
    expect(label(fromShared.next)).toBe('owned:2');

    const fromOwned = findAdjacentSessions(sessions, 1, 'owned');
    expect(fromOwned.prev).toBeNull();
    expect(label(fromOwned.next)).toBe('accepted:1');
  });

  it('tells an Owned Session from a Shared Session with the same id', () => {
    const sessions = [
      stub('accepted', 5, '2026-03-01'),
      stub('owned', 9, '2026-03-02'),
      stub('owned', 5, '2026-03-03'),
    ];

    expect(label(findAdjacentSessions(sessions, 5, 'owned').prev)).toBe('owned:9');
    expect(label(findAdjacentSessions(sessions, 5, 'accepted').next)).toBe('owned:9');
  });

  it('walks every session exactly once when dates and creation times tie', () => {
    const sessions = [
      stub('accepted', 2, '2026-03-01'),
      stub('owned', 2, '2026-03-01'),
      stub('accepted', 1, '2026-03-01'),
      stub('owned', 1, '2026-03-01'),
    ];

    const visited: string[] = [];
    let current: SessionOrderKey | null = [...sessions].sort(compareSessionsOldestFirst)[0];
    while (current) {
      visited.push(label(current)!);
      current = findAdjacentSessions(sessions, current.id, current.source).next;
    }
    expect(visited).toEqual(['owned:1', 'owned:2', 'accepted:1', 'accepted:2']);

    // Going back from the end retraces the same path.
    const back: string[] = [];
    current = sessions.find(s => label(s) === 'accepted:2')!;
    while (current) {
      back.push(label(current)!);
      current = findAdjacentSessions(sessions, current.id, current.source).prev;
    }
    expect(back).toEqual([...visited].reverse());
  });

  it('gives no neighbours for a session that is not in the list', () => {
    expect(findAdjacentSessions([stub('owned', 1, '2026-03-01')], 1, 'accepted')).toEqual({ prev: null, next: null });
  });

  it('orders ISO strings the same as Dates', () => {
    const a = { id: 1, source: 'owned' as const, date: '2026-03-02T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' };
    const b = stub('accepted', 1, '2026-03-01');
    expect(compareSessionsOldestFirst(a, b)).toBeGreaterThan(0);
  });
});
