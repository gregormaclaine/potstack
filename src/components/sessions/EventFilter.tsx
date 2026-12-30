'use client';

import clsx from 'clsx';
import { getEventColor } from '@/components/events/eventColors';
import { FILTER_TRIGGER_CLASS, filterOptionClass } from '@/components/ui/filterClasses';
import { usePopover } from '@/hooks/usePopover';
import type { PokerEvent } from '@/types';

interface EventFilterProps {
  events: PokerEvent[];
  selectedId: number | undefined;
  onChange: (eventId: number | undefined) => void;
}

/** Single-select Event picker. A native select cannot show each Event's colour. */
export default function EventFilter({ events, selectedId, onChange }: EventFilterProps) {
  const { open, setOpen, containerRef } = usePopover();
  const selected = events.find(event => event.id === selectedId);

  function select(eventId: number | undefined) {
    setOpen(false);
    if (eventId !== selectedId) onChange(eventId);
  }

  return (
    <div ref={containerRef} className='relative'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen(isOpen => !isOpen)}
        className={clsx(FILTER_TRIGGER_CLASS, 'max-w-56')}
      >
        {selected && <span className={clsx('h-2 w-2 shrink-0 rounded-full', getEventColor(selected.color).dot)} />}
        <span className='truncate'>{selected?.name ?? 'All Events'}</span>
        <span aria-hidden className='text-zinc-500'>▾</span>
      </button>
      {open && (
        <ul className='absolute left-0 top-full z-20 mt-1 max-h-60 w-56 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-lg'>
          <li>
            <button
              type='button'
              aria-pressed={selectedId === undefined}
              onClick={() => select(undefined)}
              className={filterOptionClass(selectedId === undefined)}
            >
              All Events
            </button>
          </li>
          {events.map(event => (
            <li key={event.id}>
              <button
                type='button'
                aria-pressed={event.id === selectedId}
                onClick={() => select(event.id)}
                className={filterOptionClass(event.id === selectedId)}
              >
                <span className={clsx('h-2 w-2 shrink-0 rounded-full', getEventColor(event.color).dot)} />
                <span className='truncate'>{event.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
