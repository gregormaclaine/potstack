import { describe, expect, it } from 'vitest';
import { mapAcceptedSession } from '@/lib/unified-session';

type RawSharedSession = Parameters<typeof mapAcceptedSession>[0];

const ME = 2;
const RECORDER = 1;

/**
 * A Shared Session recorded by @alice (user 1) and accepted by user 2.
 * Alice's Players in it: "Bob" (10) standing for user 2, "Carol" (11) and "Dave" (12).
 * User 2's Player for Alice is "Alice" (20).
 */
function makeSharedSession(overrides: Partial<RawSharedSession> = {}): RawSharedSession {
  return {
    id: 9000,
    sessionId: 1000,
    sessionPlayerId: 5000,
    localLocation: null,
    localNotes: null,
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    sessionPlayer: { buyIn: 50, cashOut: 20, profit: -30 },
    link: {
      id: 100,
      ownerUserId: RECORDER,
      ownerPlayerId: 10,
      linkedUserId: ME,
      linkedPlayerId: 20,
      ownerPlayer: { id: 10, name: 'Bob', group: null },
      linkedPlayer: { id: 20, name: 'Alice', group: null },
    },
    session: {
      date: new Date('2026-01-01T00:00:00.000Z'),
      location: 'The Vic',
      notes: null,
      buyIn: 50,
      cashOut: 80,
      profit: 30,
      user: { username: 'alice' },
      players: [
        { id: 5000, playerId: 10, buyIn: 50, cashOut: 20, profit: -30, player: { name: 'Bob' } },
        { id: 5001, playerId: 11, buyIn: 50, cashOut: 50, profit: 0, player: { name: 'Carol' } },
        { id: 5002, playerId: 12, buyIn: null, cashOut: null, profit: null, player: { name: 'Dave' } },
      ],
    },
    ...overrides,
  };
}

const NO_LINK_GRAPH: Parameters<typeof mapAcceptedSession>[2] = new Map();
const NO_EQUIVALENCES: Parameters<typeof mapAcceptedSession>[3] = new Map();

describe('a Shared Session whose Player Link still exists', () => {
  it('shows the recorder as the user\'s own Player for them', () => {
    const unified = mapAcceptedSession(makeSharedSession(), ME, NO_LINK_GRAPH, NO_EQUIVALENCES);

    expect(unified.players[0]).toMatchObject({
      playerId: 20,
      playerName: 'Alice',
      linkedUsername: 'alice',
      resolvedVia: 'playerLink',
      isInviter: true,
    });
  });

  it('leaves the user\'s own entry out of the Players', () => {
    const unified = mapAcceptedSession(makeSharedSession(), ME, NO_LINK_GRAPH, NO_EQUIVALENCES);

    expect(unified.players.map(p => p.playerName)).toEqual(['Alice', 'Carol', 'Dave']);
  });

  it('names a Player through a Player Equivalence made on that link', () => {
    const equivalences: typeof NO_EQUIVALENCES = new Map([
      ['11_100', { id: 21, name: 'Caz', group: null }],
    ]);

    const unified = mapAcceptedSession(makeSharedSession(), ME, NO_LINK_GRAPH, equivalences);

    expect(unified.players[1]).toMatchObject({ playerId: 21, playerName: 'Caz', resolvedVia: 'equivalence' });
  });
});

describe('a Shared Session whose Player Link was deleted', () => {
  const unlinked = () => makeSharedSession({ link: null });

  it('keeps the user\'s own result', () => {
    const unified = mapAcceptedSession(unlinked(), ME, NO_LINK_GRAPH, NO_EQUIVALENCES);

    expect(unified).toMatchObject({ id: 9000, source: 'accepted', buyIn: 50, cashOut: 20, profit: -30 });
  });

  it('shows the recorder by username, as no Player of the user\'s', () => {
    const unified = mapAcceptedSession(unlinked(), ME, NO_LINK_GRAPH, NO_EQUIVALENCES);

    expect(unified.players[0]).toEqual({
      playerId: null,
      playerName: 'alice',
      group: null,
      buyIn: 50,
      cashOut: 80,
      profit: 30,
      linkedUsername: 'alice',
      resolvedVia: null,
      isInviter: true,
    });
  });

  it('still leaves the user\'s own entry out of the Players', () => {
    const unified = mapAcceptedSession(unlinked(), ME, NO_LINK_GRAPH, NO_EQUIVALENCES);

    expect(unified.players.map(p => p.playerName)).toEqual(['alice', 'Carol', 'Dave']);
  });

  it('still names a Player through another accepted Player Link', () => {
    const linkGraph: typeof NO_LINK_GRAPH = new Map([
      [11, { id: 22, name: 'Carol C', group: null, username: 'carol' }],
    ]);

    const unified = mapAcceptedSession(unlinked(), ME, linkGraph, NO_EQUIVALENCES);

    expect(unified.players[1]).toMatchObject({
      playerId: 22,
      playerName: 'Carol C',
      linkedUsername: 'carol',
      resolvedVia: 'playerLink',
    });
  });

  it('shows the recorder\'s name for a Player nothing resolves', () => {
    const unified = mapAcceptedSession(unlinked(), ME, NO_LINK_GRAPH, NO_EQUIVALENCES);

    expect(unified.players[2]).toMatchObject({ playerId: null, playerName: 'Dave', resolvedVia: null });
  });
});
