import { describe, expect, it } from 'vitest';
import { beginReturn, saveListPosition, takeReturnedPosition, type PositionStorage } from './list-position';

/** Storage that holds `initial` under every key until something is saved. */
function fakeStorage(initial?: string): PositionStorage {
  const values = new Map<string, string>();
  return {
    getItem: key => values.get(key) ?? initial ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

const brokenStorage: PositionStorage = {
  getItem: () => {
    throw new Error('storage is blocked');
  },
  setItem: () => {
    throw new Error('storage is blocked');
  },
};

const position = { href: '/sessions?q=vic&page=2', scrollY: 840, collapsedEventIds: [3, 9] };

describe('returning to the sessions list', () => {
  it('goes back to the list as it was left and restores it there', () => {
    const storage = fakeStorage();
    saveListPosition(storage, position);

    expect(beginReturn(storage)).toBe(position.href);
    expect(takeReturnedPosition(storage, position.href)).toEqual(position);
  });

  it('goes to the plain sessions page when the list was never left', () => {
    const storage = fakeStorage();

    expect(beginReturn(storage)).toBe('/sessions');
    expect(takeReturnedPosition(storage, '/sessions')).toBeNull();
  });

  it('restores nothing on a visit that is not a return', () => {
    const storage = fakeStorage();
    saveListPosition(storage, position);

    expect(takeReturnedPosition(storage, position.href)).toBeNull();
  });

  it('restores a returned position only once', () => {
    const storage = fakeStorage();
    saveListPosition(storage, position);
    beginReturn(storage);
    takeReturnedPosition(storage, position.href);

    expect(takeReturnedPosition(storage, position.href)).toBeNull();
  });

  it('still returns to where the list was left after a restore', () => {
    const storage = fakeStorage();
    saveListPosition(storage, position);
    beginReturn(storage);
    takeReturnedPosition(storage, position.href);

    expect(beginReturn(storage)).toBe(position.href);
  });

  it('drops a return that arrives at a different list, so a later visit is not scrolled', () => {
    const storage = fakeStorage();
    saveListPosition(storage, position);
    beginReturn(storage);

    expect(takeReturnedPosition(storage, '/sessions')).toBeNull();
    expect(takeReturnedPosition(storage, position.href)).toBeNull();
  });

  it('forgets an earlier return once the list is left again', () => {
    const storage = fakeStorage();
    saveListPosition(storage, position);
    beginReturn(storage);
    saveListPosition(storage, { ...position, scrollY: 12 });

    expect(takeReturnedPosition(storage, position.href)).toBeNull();
  });
});

describe('a stored position that cannot be trusted', () => {
  const stored = (value: object) => JSON.stringify({ ...position, returning: true, ...value });

  it.each([
    ['not JSON', 'not json'],
    ['not an object', '"/sessions"'],
    ['null', 'null'],
    ['another site', stored({ href: 'https://evil.example/sessions' })],
    ['a protocol-relative address', stored({ href: '//evil.example/sessions?page=2' })],
    ['another page', stored({ href: '/dashboard' })],
    ['a Session page', stored({ href: '/sessions/7' })],
    ['a lookalike path', stored({ href: '/sessionsevil' })],
    ['a script', stored({ href: 'javascript:alert(1)//sessions?' })],
    ['a missing address', stored({ href: undefined })],
    ['a scroll offset that is not a number', stored({ scrollY: '840' })],
    ['a negative scroll offset', stored({ scrollY: -1 })],
    ['collapsed Events that are not a list', stored({ collapsedEventIds: 3 })],
    ['collapsed Events that are not ids', stored({ collapsedEventIds: ['3'] })],
  ])('is ignored when it holds %s', (_, value) => {
    const storage = fakeStorage(value);

    expect(beginReturn(storage)).toBe('/sessions');
    expect(takeReturnedPosition(storage, position.href)).toBeNull();
  });

  it('is ignored when storage cannot be used at all', () => {
    expect(() => saveListPosition(brokenStorage, position)).not.toThrow();
    expect(beginReturn(brokenStorage)).toBe('/sessions');
    expect(takeReturnedPosition(brokenStorage, position.href)).toBeNull();
  });
});
