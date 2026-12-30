'use client';

import clsx from 'clsx';
import { getEventColor } from '@/components/events/eventColors';
import { GROUP_COLORS } from '@/components/players/PlayerList';
import PlayerMultiSelect from '@/components/players/PlayerMultiSelect';
import { formatDate } from '@/lib/formatters';
import { hasActiveFilters } from '@/lib/session-filtering';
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
  players: { id: number; name: string }[];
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
  const playerGroupIds = criteria.playerGroupIds ?? [];
  const changePlayerGroups = (ids: (number | null)[]) =>
    change({ playerGroupIds: ids.length > 0 ? ids : undefined });

  // One entry per active filter value. Each new filter adds its own here,
  // except Players, whose picker draws its own chips.
  const chips: FilterChip[] = [];
  if (criteria.text !== undefined) {
    chips.push({
      key: 'text',
      label: `“${criteria.text}”`,
      onRemove: () => change({ text: undefined }),
    });
  }
  for (const id of playerGroupIds) {
    const group = playerGroups.find(g => g.id === id);
    chips.push({
      key: `player-group-${id ?? 'ungrouped'}`,
      label: id === null ? 'Ungrouped' : (group?.name ?? 'Player Group'),
      dotClass: group && (GROUP_COLORS[group.color] ?? GROUP_COLORS.zinc).bg,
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
      <SessionSearchBox key={clearCount} text={criteria.text} onChange={text => change({ text })} />

      <div className='flex flex-wrap items-center gap-2'>
        {/* Filter controls. */}
        {players.length > 0 && (
          <PlayerMultiSelect
            players={players}
            selectedIds={criteria.playerIds ?? []}
            onChange={ids => change({ playerIds: ids.length > 0 ? ids : undefined })}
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

      {hasActiveFilters(criteria) && (
        <div className='flex flex-wrap items-center gap-2'>
          {chips.map(chip => (
            <span
              key={chip.key}
              className='flex max-w-full items-center gap-1 rounded-full border border-zinc-600 bg-zinc-800 py-1 pl-3 pr-1.5 text-xs text-zinc-300'
            >
              {chip.dotClass && <span className={clsx('h-2 w-2 shrink-0 rounded-full', chip.dotClass)} />}
              <span className='truncate'>{chip.label}</span>
              <button
                type='button'
                aria-label={`Remove filter ${chip.label}`}
                onClick={chip.onRemove}
                className='ml-1 text-zinc-500 transition-colors hover:text-red-400'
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
