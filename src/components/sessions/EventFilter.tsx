'use client';

import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { getEventColor } from '@/components/events/eventColors';
import type { PokerEvent } from '@/types';

interface EventFilterProps {
  events: PokerEvent[];
  selectedId: number | undefined;
  onChange: (eventId: number | undefined) => void;
}

/** Single-select Event picker. A native select cannot show each Event's colour. */
export default function EventFilter({ events, selectedId, onChange }: EventFilterProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selected = events.find(event => event.id === selectedId);

  useEffect(() => {
    if (!open) return;
    function handleMouseDown(e: MouseEvent) {
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function select(eventId: number | undefined) {
    setOpen(false);
    if (eventId !== selectedId) onChange(eventId);
  }

  const optionClass = (isSelected: boolean) =>
    clsx(
      'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-zinc-800',
      isSelected ? 'font-medium text-zinc-100' : 'text-zinc-300',
    );

  return (
    <div ref={containerRef} className='relative'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen(isOpen => !isOpen)}
        className='flex max-w-56 items-center gap-2 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500'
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
              className={optionClass(selectedId === undefined)}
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
                className={optionClass(event.id === selectedId)}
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
