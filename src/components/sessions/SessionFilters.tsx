'use client';

import { useId, useState } from 'react';
import clsx from 'clsx';
import { getEventColor } from '@/components/events/eventColors';
import { getGroupColor } from '@/components/players/PlayerList';
import PlayerMultiSelect, { type PlayerOption } from '@/components/players/PlayerMultiSelect';
import { FILTER_CHIP_CLASS, FILTER_CHIP_REMOVE_CLASS } from '@/components/ui/filterClasses';
import { formatDate } from '@/lib/formatters';
import { UNGROUPED_PARAM } from '@/lib/session-filtering';
import type { PlayerGroup, PokerEvent } from '@/types';
import EventFilter from './EventFilter';
import PlayerGroupFilter from './PlayerGroupFilter';
import SessionDateInput from './SessionDateInput';
import SessionSearchBox from './SessionSearchBox';
import type { SessionFilterState } from './useSessionFilters';

interface FilterChip {
  key: string;
  label: string;
  /** Background class of the dot shown before the label. */
  dotClass?: string;
  onRemove: () => void;
}

interface SessionFiltersProps extends SessionFilterState {
  events: PokerEvent[];
  players: PlayerOption[];
  playerGroups: PlayerGroup[];
}

export default function SessionFilters({
  criteria,
  change,
  clearAll,
  clearCount,
  events,
  players,
  playerGroups,
}: SessionFiltersProps) {
  // Closed on every arrival: the chips and the count on the button say what is applied.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelId = useId();
  const playerIds = criteria.playerIds ?? [];
  const changePlayers = (ids: number[]) => change({ playerIds: ids.length > 0 ? ids : undefined });
  const playerGroupIds = criteria.playerGroupIds ?? [];
  const changePlayerGroups = (ids: (number | null)[]) =>
    change({ playerGroupIds: ids.length > 0 ? ids : undefined });

  // One entry per active filter value. The search text has none, as its box is always in view.
  const chips: FilterChip[] = [];
  for (const id of playerIds) {
    const name = players.find(p => p.id === id)?.name ?? 'Player';
    chips.push({
      key: `player-${id}`,
      label: name,
      onRemove: () => changePlayers(playerIds.filter(other => other !== id)),
    });
  }
  for (const id of playerGroupIds) {
    const group = playerGroups.find(g => g.id === id);
    chips.push({
      key: `player-group-${id ?? UNGROUPED_PARAM}`,
      label: id === null ? 'Ungrouped' : (group?.name ?? 'Player Group'),
      dotClass: group && getGroupColor(group.color).bg,
      onRemove: () => changePlayerGroups(playerGroupIds.filter(other => other !== id)),
    });
  }
  if (criteria.eventId !== undefined) {
    const event = events.find(e => e.id === criteria.eventId);
    chips.push({
      key: 'event',
      label: event?.name ?? 'Event',
      dotClass: event && getEventColor(event.color).dot,
      onRemove: () => change({ eventId: undefined }),
    });
  }
  if (criteria.from !== undefined) {
    chips.push({
      key: 'from',
      label: `From ${formatDate(criteria.from)}`,
      onRemove: () => change({ from: undefined }),
    });
  }
  if (criteria.to !== undefined) {
    chips.push({
      key: 'to',
      label: `To ${formatDate(criteria.to)}`,
      onRemove: () => change({ to: undefined }),
    });
  }

  return (
    <section aria-label='Filter sessions' className='mb-4 flex flex-col gap-3'>
      <div className='flex items-center gap-2'>
        <SessionSearchBox key={clearCount} text={criteria.text} onChange={text => change({ text })} />
        <button
          type='button'
          aria-label={chips.length > 0 ? `Filters, ${chips.length} active` : 'Filters'}
          aria-expanded={panelOpen}
          aria-controls={panelId}
          onClick={() => setPanelOpen(open => !open)}
          className={clsx(
            'relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-md border transition-colors focus:outline-none focus:ring-1 focus:ring-emerald-500 sm:h-[38px] sm:w-[38px]',
            panelOpen || chips.length > 0
              ? 'border-emerald-600 bg-emerald-950/40 text-emerald-400'
              : 'border-zinc-700 bg-zinc-800 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200',
          )}
        >
          <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='currentColor' className='h-4 w-4' aria-hidden='true'>
            <path
              fillRule='evenodd'
              clipRule='evenodd'
              d='M2.628 1.601C5.028 1.206 7.49 1 10 1s4.973.206 7.372.601a.75.75 0 0 1 .628.74v2.288a2.25 2.25 0 0 1-.659 1.59l-4.682 4.683a2.25 2.25 0 0 0-.659 1.59v3.037c0 .684-.31 1.33-.844 1.757l-1.937 1.55A.75.75 0 0 1 8 18.25v-5.757a2.25 2.25 0 0 0-.659-1.591L2.659 6.22A2.25 2.25 0 0 1 2 4.629V2.34a.75.75 0 0 1 .628-.74Z'
            />
          </svg>
          {chips.length > 0 && (
            <span className='absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-semibold leading-none text-zinc-950'>
              {chips.length}
            </span>
          )}
        </button>
      </div>

      {panelOpen && (
        <div id={panelId} className='flex flex-wrap items-center gap-2'>
          {players.length > 0 && (
            <PlayerMultiSelect
              label='Players'
              players={players}
              selectedIds={playerIds}
              onChange={changePlayers}
              showChips={false}
            />
          )}
          {playerGroups.length > 0 && (
            <PlayerGroupFilter playerGroups={playerGroups} selectedIds={playerGroupIds} onChange={changePlayerGroups} />
          )}
          {events.length > 0 && (
            <EventFilter events={events} selectedId={criteria.eventId} onChange={eventId => change({ eventId })} />
          )}
          <SessionDateInput
            key={`from-${clearCount}`}
            label='From'
            day={criteria.from}
            max={criteria.to}
            onChange={from => change({ from })}
          />
          <SessionDateInput
            key={`to-${clearCount}`}
            label='To'
            day={criteria.to}
            min={criteria.from}
            onChange={to => change({ to })}
          />
        </div>
      )}

      {chips.length > 0 && (
        <div className='flex flex-wrap items-center gap-2'>
          {chips.map(chip => (
            <span key={chip.key} className={clsx(FILTER_CHIP_CLASS, 'max-w-full')}>
              {chip.dotClass && <span className={clsx('h-2 w-2 shrink-0 rounded-full', chip.dotClass)} />}
              <span className='truncate'>{chip.label}</span>
              <button
                type='button'
                aria-label={`Remove filter ${chip.label}`}
                onClick={chip.onRemove}
                className={FILTER_CHIP_REMOVE_CLASS}
              >
                ×
              </button>
            </span>
          ))}
          <button
            type='button'
            onClick={clearAll}
            className='px-1 text-xs text-zinc-500 transition-colors hover:text-zinc-300'
          >
            Clear all
          </button>
        </div>
      )}
    </section>
  );
}
