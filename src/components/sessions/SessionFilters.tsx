'use client';

import { hasActiveFilters } from '@/lib/session-filtering';
import SessionSearchBox from './SessionSearchBox';
import type { SessionFilterState } from './useSessionFilters';

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export default function SessionFilters({ criteria, change, clearAll, clearCount }: SessionFilterState) {
  // One entry per active filter value. Each new filter adds its own here.
  const chips: FilterChip[] = [];
  if (criteria.text !== undefined) {
    chips.push({
      key: 'text',
      label: `“${criteria.text}”`,
      onRemove: () => change({ text: undefined }),
    });
  }

  return (
    <section aria-label='Filter sessions' className='mb-4 flex flex-col gap-3'>
      <SessionSearchBox key={clearCount} text={criteria.text} onChange={text => change({ text })} />

      <div className='flex flex-wrap items-center gap-2 empty:hidden'>
        {/* Filter controls: Players, Player Groups, Event and date range go here. */}
      </div>

      {hasActiveFilters(criteria) && (
        <div className='flex flex-wrap items-center gap-2'>
          {chips.map(chip => (
            <span
              key={chip.key}
              className='flex max-w-full items-center gap-1 rounded-full border border-zinc-600 bg-zinc-800 py-1 pl-3 pr-1.5 text-xs text-zinc-300'
            >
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
