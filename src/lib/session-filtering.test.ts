import { describe, expect, it } from 'vitest';
import {
  getSearchSnippets,
  hasActiveFilters,
  listSessions,
  parseSessionCriteria,
  sessionsHref,
  type SessionBlock,
  type SessionCriteria,
} from '@/lib/session-filtering';
import type { PlayerGroup, PokerEvent, UnifiedSession, UnifiedSessionPlayer } from '@/types';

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

function makePlayer(playerId: number | null, playerName = `Player ${playerId}`): UnifiedSessionPlayer {
  return {
    playerId,
    playerName,
    group: null,
    buyIn: null,
    cashOut: null,
    profit: null,
    linkedUsername: null,
    resolvedVia: null,
    isInviter: false,
  };
}

function makeEvent(overrides: Partial<PokerEvent> & { id: number }): PokerEvent {
  return {
    name: `Event ${overrides.id}`,
    startDate: '2026-03-10T00:00:00.000Z',
    endDate: '2026-03-14T00:00:00.000Z',
    color: 'emerald',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const UNI: PlayerGroup = { id: 1, name: 'Uni', color: 'indigo' };
const WORK: PlayerGroup = { id: 2, name: 'Work', color: 'rose' };
const HOME: PlayerGroup = { id: 3, name: 'Home', color: 'cyan' };

/** One Player for each Player Group given, null being a Player without one. */
function playersIn(...groups: (PlayerGroup | null)[]): UnifiedSessionPlayer[] {
  return groups.map((group, i) => ({ ...makePlayer(i + 1), group }));
}

/** The ids of the Sessions a block shows, in display order. */
function idsOf(block: SessionBlock): number[] {
  return block.kind === 'event' ? block.sessions.map(s => s.id) : [block.session.id];
}

/** A Session on the given day of March 2026. */
function onMarch(day: number, overrides: Partial<UnifiedSession> & { id: number }): UnifiedSession {
  return makeSession({ date: new Date(Date.UTC(2026, 2, day)).toISOString(), ...overrides });
}

describe('Event blocks', () => {
  it('collects the Sessions inside an Event into one block, placed by the Event start date', () => {
    const sessions = [onMarch(20, { id: 1 }), onMarch(13, { id: 2 }), onMarch(11, { id: 3 }), onMarch(5, { id: 4 })];
    const event = makeEvent({ id: 7 });

    const { blocks } = listSessions(sessions, { page: 1 }, [event]);

    expect(blocks).toEqual([
      { kind: 'session', session: sessions[0] },
      { kind: 'event', event, sessions: [sessions[1], sessions[2]] },
      { kind: 'session', session: sessions[3] },
    ]);
  });

  it('puts a Shared Session inside the Event it falls in', () => {
    const sessions = [onMarch(12, { id: 1, source: 'accepted', profit: 30 }), onMarch(11, { id: 1, profit: -10 })];
    const event = makeEvent({ id: 7 });

    expect(listSessions(sessions, { page: 1 }, [event]).blocks).toEqual([{ kind: 'event', event, sessions }]);
  });

  it('includes the first and last days of the Event', () => {
    const sessions = [onMarch(15, { id: 1 }), onMarch(14, { id: 2 }), onMarch(10, { id: 3 }), onMarch(9, { id: 4 })];

    const { blocks } = listSessions(sessions, { page: 1 }, [makeEvent({ id: 7 })]);

    expect(blocks.map(block => [block.kind, idsOf(block)])).toEqual([
      ['session', [1]],
      ['event', [2, 3]],
      ['session', [4]],
    ]);
  });

  it('shows a Session inside two overlapping Events once, under the later-starting Event', () => {
    const trip = makeEvent({ id: 1, startDate: '2026-03-01T00:00:00.000Z', endDate: '2026-03-31T00:00:00.000Z' });
    const festival = makeEvent({ id: 2, startDate: '2026-03-10T00:00:00.000Z', endDate: '2026-03-14T00:00:00.000Z' });
    const sessions = [onMarch(20, { id: 1 }), onMarch(12, { id: 2 }), onMarch(5, { id: 3 })];

    const { blocks } = listSessions(sessions, { page: 1 }, [trip, festival]);

    expect(blocks).toEqual([
      { kind: 'event', event: festival, sessions: [sessions[1]] },
      { kind: 'event', event: trip, sessions: [sessions[0], sessions[2]] },
    ]);
  });

  it('leaves out an Event with no Sessions', () => {
    const sessions = [onMarch(20, { id: 1 })];

    expect(listSessions(sessions, { page: 1 }, [makeEvent({ id: 7 })]).blocks).toEqual([
      { kind: 'session', session: sessions[0] },
    ]);
  });

  it('shows a filtered list flat, with no Event blocks', () => {
    const sessions = [onMarch(12, { id: 1, location: 'The Vic' }), onMarch(11, { id: 2, location: 'The Vic' })];

    const { blocks } = listSessions(sessions, { page: 1, text: 'vic' }, [makeEvent({ id: 7 })]);

    expect(blocks.map(block => block.kind)).toEqual(['session', 'session']);
  });
});

describe('pagination around Events', () => {
  /** `count` Sessions on consecutive days going back from the given day of 2026, with ids from `firstId` up. */
  const run = (firstId: number, count: number, lastDayOfYear: number) =>
    Array.from({ length: count }, (_, i) =>
      makeSession({ id: firstId + i, profit: 1, date: new Date(Date.UTC(2026, 0, lastDayOfYear - i)).toISOString() }),
    );
  const dayOfYear = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString();
  const pagesOf = (sessions: UnifiedSession[], events: PokerEvent[], criteria: Partial<SessionCriteria> = {}) => {
    const { totalPages } = listSessions(sessions, { page: 1, ...criteria }, events);
    return Array.from({ length: totalPages }, (_, i) => listSessions(sessions, { page: i + 1, ...criteria }, events));
  };

  // Newest first: 18 Sessions alone (days 200-183), an Event of 6 (days 182-177), then 21 alone (days 176-156).
  const sessions = [...run(1, 18, 200), ...run(19, 6, 182), ...run(25, 21, 176)];
  const event = makeEvent({ id: 7, startDate: dayOfYear(177), endDate: dayOfYear(182) });

  it('brings an Event that crosses the end of a page onto that page whole', () => {
    const pages = pagesOf(sessions, [event]);

    expect(pages.map(page => page.blocks.flatMap(idsOf).length)).toEqual([24, 20, 1]);
    expect(pages[0].blocks.at(-1)).toMatchObject({ kind: 'event', sessions: sessions.slice(18, 24) });
    expect(pages[1].blocks.every(block => block.kind === 'session')).toBe(true);
  });

  it('shows every Session exactly once across the pages, newest first', () => {
    expect(pagesOf(sessions, [event]).flatMap(page => page.blocks.flatMap(idsOf))).toEqual(sessions.map(s => s.id));
  });

  it('counts pages by blocks and shows the last page when the requested page is beyond the end', () => {
    expect(listSessions(sessions, { page: 99 }, [event])).toMatchObject({ page: 3, totalPages: 3, matchCount: 45 });
    expect(listSessions(sessions, { page: 99 }, [event]).blocks.flatMap(idsOf)).toEqual([45]);
  });

  it('starts a new page for an Event once the page already holds 20 Sessions', () => {
    const exact = [...run(1, 20, 200), ...run(21, 6, 180)];
    const pages = pagesOf(exact, [makeEvent({ id: 7, startDate: dayOfYear(175), endDate: dayOfYear(180) })]);

    expect(pages.map(page => page.blocks.flatMap(idsOf).length)).toEqual([20, 6]);
  });

  it('keeps an Event with more Sessions than a page whole', () => {
    const big = [...run(1, 5, 200), ...run(6, 30, 195), ...run(36, 3, 165)];
    const pages = pagesOf(big, [makeEvent({ id: 7, startDate: dayOfYear(166), endDate: dayOfYear(195) })]);

    expect(pages.map(page => page.blocks.flatMap(idsOf).length)).toEqual([35, 3]);
  });

  it('pages a filtered list 20 Sessions at a time, dividing what would be an Event', () => {
    const pages = pagesOf(sessions, [event], { from: '2026-01-01' });

    expect(pages.map(page => page.blocks.length)).toEqual([20, 20, 5]);
    expect(pages[0]).toMatchObject({ matchCount: 45, totalCount: 45, netProfit: 45 });
  });

  it('leaves the counts and net profit of an unfiltered list unchanged by Events', () => {
    expect(listSessions(sessions, { page: 2 }, [event])).toMatchObject({ matchCount: 45, totalCount: 45, netProfit: 45 });
  });
});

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

    expect(result.blocks.flatMap(idsOf)).toEqual([3, 1, 4, 2]);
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
    const pages = [1, 2, 3].map(page => listSessions(sessions, { page }).blocks.flatMap(idsOf));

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
    expect(result.blocks.flatMap(idsOf)).toEqual([41, 42, 43, 44, 45]);
  });

  it('gives a single empty page when there are no sessions', () => {
    expect(listSessions([], { page: 4 })).toMatchObject({
      blocks: [],
      totalCount: 0,
      page: 1,
      totalPages: 1,
    });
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

describe('free-text search', () => {
  const search = (text: string, sessions: UnifiedSession[]) =>
    listSessions(sessions, { page: 1, text }).blocks.flatMap(idsOf).sort((a, b) => a - b);

  it('matches Notes or location, ignoring case', () => {
    const sessions = [
      makeSession({ id: 1, notes: 'That DODGY dealer again' }),
      makeSession({ id: 2, location: 'Dodgy Dave’s flat' }),
      makeSession({ id: 3, notes: 'Quiet night', location: 'Home' }),
    ];

    expect(search('dOdGy', sessions)).toEqual([1, 2]);
  });

  it('requires every word, in any order and split across Notes and location', () => {
    const sessions = [
      makeSession({ id: 1, notes: 'Dodgy dealer', location: 'Vic Casino' }),
      makeSession({ id: 2, notes: 'Dodgy dealer', location: 'Home' }),
      makeSession({ id: 3, notes: 'Lovely dealer', location: 'Vic Casino' }),
      makeSession({ id: 4, notes: 'The vic is dodgy' }),
    ];

    expect(search('  vic \t dodgy ', sessions)).toEqual([1, 4]);
  });

  it('does not match a word that only appears across the join of the two fields', () => {
    expect(search('homeward', [makeSession({ id: 1, notes: 'home', location: 'ward' })])).toEqual([]);
  });

  it('searches the Notes the user sees on a Shared Session', () => {
    // The unified shape already holds the user's local notes in place of the recorder's 'Dave tilted hard'.
    const shared = makeSession({ id: 1, source: 'accepted', notes: 'My best bluff' });

    expect(search('bluff', [shared])).toEqual([1]);
    expect(search('tilted', [shared])).toEqual([]);
  });

  it('can still match on location when a session has no Notes', () => {
    const sessions = [makeSession({ id: 1, location: 'Vic' }), makeSession({ id: 2 })];

    expect(search('vic', sessions)).toEqual([1]);
    expect(search('null', sessions)).toEqual([]);
  });
});

describe('Event filter', () => {
  const vegas = makeEvent({ id: 7 });
  const other = makeEvent({ id: 8, startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-12-31T00:00:00.000Z' });

  it('keeps Owned and Shared Sessions dated within the Event, first and last days included', () => {
    const sessions = [
      makeSession({ id: 1, date: '2026-03-15T00:00:00.000Z' }),
      makeSession({ id: 2, date: '2026-03-14T00:00:00.000Z' }),
      makeSession({ id: 3, date: '2026-03-12T00:00:00.000Z', source: 'accepted' }),
      makeSession({ id: 4, date: '2026-03-10T00:00:00.000Z', source: 'accepted' }),
      makeSession({ id: 5, date: '2026-03-09T00:00:00.000Z' }),
    ];

    const result = listSessions(sessions, { page: 1, eventId: 7 }, [other, vegas]);

    expect(result.blocks.flatMap(idsOf)).toEqual([2, 3, 4]);
  });
});

describe('date range filter', () => {
  const sessions = [
    makeSession({ id: 1, date: '2026-03-14T00:00:00.000Z', notes: 'Dodgy dealer' }),
    makeSession({ id: 2, date: '2026-03-13T00:00:00.000Z', source: 'accepted', notes: 'Dodgy dealer' }),
    makeSession({ id: 3, date: '2026-03-12T00:00:00.000Z', notes: 'Quiet night' }),
    makeSession({ id: 4, date: '2026-03-11T00:00:00.000Z', notes: 'Dodgy dealer' }),
  ];
  const idsFor = (filters: Partial<SessionCriteria>, events: PokerEvent[] = []) =>
    listSessions(sessions, { page: 1, ...filters }, events).blocks.flatMap(idsOf);

  it('keeps sessions on or after a start date alone', () => {
    expect(idsFor({ from: '2026-03-13' })).toEqual([1, 2]);
  });

  it('keeps sessions on or before an end date alone', () => {
    expect(idsFor({ to: '2026-03-12' })).toEqual([3, 4]);
  });

  it('keeps sessions between both dates, including a range of one day', () => {
    expect(idsFor({ from: '2026-03-12', to: '2026-03-13' })).toEqual([2, 3]);
    expect(idsFor({ from: '2026-03-12', to: '2026-03-12' })).toEqual([3]);
  });

  it('matches nothing when the start date is after the end date', () => {
    expect(idsFor({ from: '2026-03-14', to: '2026-03-11' })).toEqual([]);
  });

  it('narrows an Event to the overlap, whichever of the two starts first', () => {
    const event = makeEvent({ id: 7, startDate: '2026-03-12T00:00:00.000Z', endDate: '2026-03-13T00:00:00.000Z' });

    expect(idsFor({ eventId: 7, from: '2026-03-13', to: '2026-03-31' }, [event])).toEqual([2]);
    expect(idsFor({ eventId: 7, from: '2026-03-01', to: '2026-03-12' }, [event])).toEqual([3]);
    expect(idsFor({ eventId: 7, from: '2026-03-14' }, [event])).toEqual([]);
  });

  it('combines with an Event and free text as AND', () => {
    const event = makeEvent({ id: 7, startDate: '2026-03-11T00:00:00.000Z', endDate: '2026-03-13T00:00:00.000Z' });

    expect(idsFor({ text: 'dodgy', eventId: 7 }, [event])).toEqual([2, 4]);
    expect(idsFor({ text: 'dodgy', eventId: 7, from: '2026-03-12' }, [event])).toEqual([2]);
  });
});

describe('Player filter', () => {
  const [tom, sarah, priya, neverPlayed] = [1, 2, 3, 4];
  const sessions = [
    makeSession({ id: 1, players: [makePlayer(tom), makePlayer(sarah), makePlayer(priya)] }),
    makeSession({ id: 2, players: [makePlayer(tom)] }),
    makeSession({ id: 3, players: [makePlayer(sarah), makePlayer(priya)] }),
    makeSession({ id: 4 }),
  ];
  const matchingIds = (playerIds: number[], from = sessions) =>
    listSessions(from, { page: 1, playerIds }).blocks.flatMap(idsOf).sort((a, b) => a - b);

  it('keeps only sessions the selected Player played in', () => {
    expect(matchingIds([tom])).toEqual([1, 2]);
  });

  it('requires every selected Player to have played', () => {
    expect(matchingIds([tom, sarah])).toEqual([1]);
    expect(matchingIds([priya, sarah])).toEqual([1, 3]);
  });

  it('matches nothing when a selected Player played in no session', () => {
    expect(matchingIds([neverPlayed])).toEqual([]);
    expect(matchingIds([tom, neverPlayed])).toEqual([]);
  });

  it("matches a Shared Session through the user's mapped Players, never through unmapped ones", () => {
    const shared = [
      makeSession({ id: 5, source: 'accepted', players: [makePlayer(tom, 'Tom'), makePlayer(null, 'Sarah')] }),
      makeSession({ id: 6, source: 'accepted', players: [makePlayer(null, 'Tom')] }),
    ];

    expect(matchingIds([tom], shared)).toEqual([5]);
    expect(matchingIds([tom, sarah], shared)).toEqual([]);
  });

  it('combines with an Event, a date range and free text as AND', () => {
    const inEvent = { date: '2026-03-12T00:00:00.000Z', notes: 'Dodgy dealer', players: [makePlayer(tom)] };
    const candidates = [
      makeSession({ ...inEvent, id: 1 }),
      makeSession({ ...inEvent, id: 2, players: [makePlayer(sarah)] }),
      makeSession({ ...inEvent, id: 3, notes: null }),
      makeSession({ ...inEvent, id: 4, date: '2026-03-11T00:00:00.000Z' }),
      makeSession({ ...inEvent, id: 5, date: '2026-03-20T00:00:00.000Z' }),
    ];
    const criteria = { page: 1, playerIds: [tom], text: 'dealer', eventId: 7, from: '2026-03-12' };

    expect(listSessions(candidates, criteria, [makeEvent({ id: 7 })]).blocks.flatMap(idsOf)).toEqual([1]);
  });

  it('combines with the Player Group filter as AND', () => {
    const uniPlayers = playersIn(UNI, UNI);
    const candidates = [
      makeSession({ id: 1, players: uniPlayers }),
      makeSession({ id: 2, players: uniPlayers.slice(0, 1) }),
      makeSession({ id: 3, players: playersIn(WORK, WORK) }),
    ];

    expect(
      listSessions(candidates, { page: 1, playerIds: [2], playerGroupIds: [UNI.id] }).blocks.flatMap(idsOf),
    ).toEqual([1]);
  });
});

describe('Player Group filter', () => {
  const sessions = [
    makeSession({ id: 1, players: playersIn(UNI, UNI, WORK) }),
    makeSession({ id: 2, players: playersIn(WORK, WORK, HOME) }),
    makeSession({ id: 3, players: playersIn(UNI, WORK) }),
    makeSession({ id: 4, players: playersIn(UNI, null, null) }),
    makeSession({ id: 5, players: [] }),
  ];
  const matching = (playerGroupIds: (number | null)[]) =>
    listSessions(sessions, { page: 1, playerGroupIds }).blocks.flatMap(idsOf).sort((a, b) => a - b);

  it('keeps sessions where the Player Group is predominant, not those with a minority Player from it', () => {
    expect(matching([UNI.id])).toEqual([1, 3]);
    expect(matching([HOME.id])).toEqual([]);
  });

  it('keeps sessions matching any of several Player Groups', () => {
    expect(matching([UNI.id, WORK.id])).toEqual([1, 2, 3]);
  });

  it('matches a session with two Predominant Groups by either', () => {
    expect(matching([UNI.id])).toContain(3);
    expect(matching([WORK.id])).toEqual([2, 3]);
  });

  it('matches Ungrouped only where most Players have no Player Group, alone or beside a Player Group', () => {
    expect(matching([null])).toEqual([4]);
    expect(matching([null, WORK.id])).toEqual([2, 3, 4]);
  });

  it("matches a Shared Session through the user's own Players, an unmapped Player adding no Player Group", () => {
    const [mapped, unmapped] = playersIn(UNI, null);
    const unknown = { ...unmapped, playerId: null, playerName: "Recorder's Tom" };
    const shared = [
      makeSession({ id: 1, source: 'accepted', players: [mapped, unknown] }),
      makeSession({ id: 2, source: 'accepted', players: [unknown] }),
    ];

    expect(listSessions(shared, { page: 1, playerGroupIds: [UNI.id] }).blocks.flatMap(idsOf)).toEqual([1]);
    expect(listSessions(shared, { page: 1, playerGroupIds: [null] }).blocks.flatMap(idsOf)).toEqual([2]);
  });

  it('combines with the other filters as AND', () => {
    const atVic = [
      makeSession({ id: 1, location: 'Vic', players: playersIn(UNI) }),
      makeSession({ id: 2, location: 'Vic', players: playersIn(WORK) }),
      makeSession({ id: 3, location: 'Home', players: playersIn(UNI) }),
    ];
    const criteria = { page: 1, text: 'vic', playerGroupIds: [UNI.id] };

    expect(listSessions(atVic, criteria).blocks.flatMap(idsOf)).toEqual([1]);
  });
});

describe('search snippets', () => {
  /** Snippets as text, with matched parts in [brackets] and cut ends as an ellipsis. */
  const snippets = (text: string, session: Partial<UnifiedSession>) =>
    getSearchSnippets(makeSession({ id: 1, ...session }), text).map(({ field, parts, cutBefore, cutAfter }) => {
      const body = parts.map(part => (part.matched ? `[${part.text}]` : part.text)).join('');
      return `${field}: ${cutBefore ? '…' : ''}${body}${cutAfter ? '…' : ''}`;
    });

  it('marks every occurrence of every word, ignoring case but keeping the original text', () => {
    expect(snippets('DEALER dodgy', { notes: 'Dodgy dealer, very dodgy' })).toEqual([
      'notes: [Dodgy] [dealer], very [dodgy]',
    ]);
  });

  it('shows only the fields that contain a searched word', () => {
    expect(snippets('vic', { notes: 'Quiet night', location: 'The Vic' })).toEqual(['location: The [Vic]']);
    expect(snippets('vic dodgy', { notes: 'Dodgy dealer', location: 'The Vic' })).toEqual([
      'notes: [Dodgy] dealer',
      'location: The [Vic]',
    ]);
    expect(snippets('vic', {})).toEqual([]);
  });

  it('merges overlapping and touching matches', () => {
    expect(snippets('deal ealer', { notes: 'dealer' })).toEqual(['notes: [dealer]']);
    expect(snippets('ana', { notes: 'banana' })).toEqual(['notes: b[anana]']);
  });

  it('highlights the right characters when lower-casing changes the length of the text', () => {
    expect(snippets('dealer', { notes: 'İİİ 🃏 Dealer' })).toEqual(['notes: İİİ 🃏 [Dealer]']);
  });

  it('keeps markup characters as ordinary text', () => {
    expect(snippets('bold', { notes: '<b>bold</b> & more' })).toEqual(['notes: <b>[bold]</b> & more']);
  });

  it('uses the Notes the user sees on a Shared Session', () => {
    expect(snippets('bluff', { source: 'accepted', notes: 'My best bluff' })).toEqual(['notes: My best [bluff]']);
  });

  it('cuts long Notes around the first match, at word boundaries', () => {
    const filler = 'word '.repeat(100).trim();
    const [snippet] = snippets('dodgy', { notes: `${filler} dodgy dealer ${filler} dodgy` });

    expect(snippet).toMatch(/^notes: …(word )+\[dodgy\] dealer( word)+…$/);
    expect(snippet.length).toBeLessThan(180);
  });

  it('only marks a cut on the side where text was left out', () => {
    const filler = 'word '.repeat(100).trim();

    expect(snippets('dodgy', { notes: `dodgy ${filler}` })[0]).toMatch(/^notes: \[dodgy\]( word)+…$/);
    expect(snippets('dodgy', { notes: `${filler} dodgy` })[0]).toMatch(/^notes: …(word )+\[dodgy\]$/);
  });

  it('still shows the match when long Notes have no spaces to cut at', () => {
    const [snippet] = snippets('dodgy', { notes: `${'x'.repeat(300)}dodgy${'y'.repeat(300)}` });

    expect(snippet).toMatch(/^notes: …x+\[dodgy\]y+…$/);
    expect(snippet.length).toBeLessThan(180);
  });
});

describe('summary', () => {
  it('covers every match, not just the page shown, alongside the full total', () => {
    const sessions = Array.from({ length: 50 }, (_, i) =>
      makeSession({ id: i + 1, notes: i < 30 ? 'cash game' : 'tournament', profit: i < 30 ? 10 : -1000 }),
    );

    expect(listSessions(sessions, { page: 2, text: 'cash' })).toMatchObject({
      matchCount: 30,
      totalCount: 50,
      netProfit: 300,
      page: 2,
      totalPages: 2,
    });
  });

  it('is zero with one empty page when nothing matches', () => {
    expect(listSessions([makeSession({ id: 1, profit: 40 })], { page: 3, text: 'zebra' })).toEqual({
      blocks: [],
      matchCount: 0,
      totalCount: 1,
      netProfit: 0,
      page: 1,
      totalPages: 1,
    });
  });
});

describe('search text in the query parameters', () => {
  it('reads trimmed text, using the first value when repeated', () => {
    expect(parseSessionCriteria({ q: '  dodgy dealer ' }).text).toBe('dodgy dealer');
    expect(parseSessionCriteria({ q: ['tom', 'sarah'] }).text).toBe('tom');
  });

  it.each([[undefined], [''], ['   '], [[]]])('is no filter when the parameter is %j', q => {
    expect(hasActiveFilters(parseSessionCriteria({ q }))).toBe(false);
  });
});

describe('Players in the query parameters', () => {
  const players = [{ id: 1 }, { id: 2 }, { id: 3 }];

  it('reads a comma-separated list, using the first value when repeated', () => {
    expect(parseSessionCriteria({ players: '2' }, { players })).toEqual({ page: 1, playerIds: [2] });
    expect(parseSessionCriteria({ players: '3,1' }, { players })).toEqual({ page: 1, playerIds: [3, 1] });
    expect(parseSessionCriteria({ players: ['1,2', '3'] }, { players })).toEqual({ page: 1, playerIds: [1, 2] });
  });

  it('drops unknown, malformed and repeated ids but keeps the rest', () => {
    expect(parseSessionCriteria({ players: '1,99,nope,,-2,2.5,1,3' }, { players }).playerIds).toEqual([1, 3]);
  });

  it.each([[undefined], [''], [[]], [','], ['99'], ['nope']])('is no filter when the parameter is %j', value => {
    expect(hasActiveFilters(parseSessionCriteria({ players: value }, { players }))).toBe(false);
  });

  it('is no filter when the known Players are not given', () => {
    expect(hasActiveFilters(parseSessionCriteria({ players: '1' }))).toBe(false);
  });
});

describe('Event in the query parameters', () => {
  const events = [makeEvent({ id: 7 }), makeEvent({ id: 8 })];

  it('reads the id of a known Event, using the first value when repeated', () => {
    expect(parseSessionCriteria({ event: '7' }, { events }).eventId).toBe(7);
    expect(parseSessionCriteria({ event: ['8', '7'] }, { events }).eventId).toBe(8);
  });

  it.each([[undefined], [''], [[]], ['99'], ['abc'], ['-7'], ['7.0'], ['7,8']])(
    'is no filter when the parameter is %j',
    event => {
      expect(hasActiveFilters(parseSessionCriteria({ event }, { events }))).toBe(false);
    },
  );
});

describe('Player Groups in the query parameters', () => {
  const playerGroups = [UNI, WORK];
  const parse = (value: string | string[] | undefined) =>
    parseSessionCriteria({ playerGroups: value }, { playerGroups });

  it('reads a comma-separated list, with a reserved value for Ungrouped', () => {
    expect(parse('2').playerGroupIds).toEqual([2]);
    expect(parse('2,ungrouped,1').playerGroupIds).toEqual([2, null, 1]);
    expect(parse(['1', '2']).playerGroupIds).toEqual([1]);
  });

  it('drops unknown, malformed and repeated ids, keeping the rest', () => {
    expect(parse('99,1,,abc,-2,1').playerGroupIds).toEqual([1]);
  });

  it.each([[undefined], [''], [[]], ['99'], ['abc'], [',']])('is no filter when the parameter is %j', value => {
    expect(hasActiveFilters(parse(value))).toBe(false);
  });
});

describe('date range in the query parameters', () => {
  it('reads either date alone or both, using the first value when repeated', () => {
    expect(parseSessionCriteria({ from: '2026-03-01' })).toEqual({ page: 1, from: '2026-03-01' });
    expect(parseSessionCriteria({ to: '2028-02-29' })).toEqual({ page: 1, to: '2028-02-29' });
    expect(parseSessionCriteria({ from: ['2026-03-01', '2026-04-01'], to: '2026-03-31' })).toEqual({
      page: 1,
      from: '2026-03-01',
      to: '2026-03-31',
    });
  });

  it.each([
    [undefined],
    [''],
    [[]],
    ['yesterday'],
    ['2026-3-1'],
    ['01/03/2026'],
    ['2026-13-01'],
    ['2026-02-30'],
    ['2026-03-01T00:00:00.000Z'],
    // What a date input passes through while the year 2026 is typed.
    ['0002-03-01'],
    ['0020-03-01'],
    ['0202-03-01'],
  ])('is no filter when a date is %j', date => {
    expect(hasActiveFilters(parseSessionCriteria({ from: date, to: date }))).toBe(false);
  });

  it('keeps the valid date when the other is malformed', () => {
    expect(parseSessionCriteria({ from: 'nope', to: '2026-03-31' })).toEqual({ page: 1, to: '2026-03-31' });
  });
});

describe('sessions page URL', () => {
  /** What Next.js would hand the page for a given URL. */
  const paramsOf = (href: string) => Object.fromEntries(new URL(href, 'http://localhost').searchParams);

  it('is the bare path for the first page with no filters', () => {
    expect(sessionsHref({ page: 1 })).toBe('/sessions');
  });

  it('leaves out the first page but names any other', () => {
    expect(sessionsHref({ page: 1, text: 'vic' })).toBe('/sessions?q=vic');
    expect(sessionsHref({ page: 2, text: 'vic' })).toBe('/sessions?q=vic&page=2');
  });

  it.each<SessionCriteria>([
    { page: 1 },
    { page: 4 },
    { page: 3, text: 'Tom & Sarah + 50% #1 café?' },
    { page: 1, playerIds: [4] },
    { page: 2, playerIds: [5, 4], eventId: 7 },
    { page: 1, eventId: 7 },
    { page: 1, from: '2026-03-01' },
    { page: 2, playerGroupIds: [2, null] },
    { page: 2, text: 'vic', eventId: 7, from: '2026-03-01', to: '2026-03-31' },
  ])('reads back to the same criteria: %j', criteria => {
    const known = {
      events: [makeEvent({ id: 7 })],
      players: [{ id: 4 }, { id: 5 }],
      playerGroups: [UNI, WORK],
    };

    expect(parseSessionCriteria(paramsOf(sessionsHref(criteria)), known)).toEqual(criteria);
  });
});

describe('whether any filter is active', () => {
  it('ignores the page and filters left undefined', () => {
    expect(hasActiveFilters({ page: 3 })).toBe(false);
    expect(hasActiveFilters({ page: 1, text: undefined })).toBe(false);
    expect(hasActiveFilters({ page: 1, text: 'vic' })).toBe(true);
  });
});
