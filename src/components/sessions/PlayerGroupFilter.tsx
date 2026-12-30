'use client';

import clsx from 'clsx';
import { GROUP_COLORS } from '@/components/players/PlayerList';
import type { PlayerGroup } from '@/types';
import { usePopover } from './usePopover';

interface PlayerGroupFilterProps {
  playerGroups: PlayerGroup[];
  /** Null stands for "Ungrouped". */
  selectedIds: (number | null)[];
  onChange: (selectedIds: (number | null)[]) => void;
}

/** Multi-select Player Group picker. Stays open so that several can be picked in one go. */
export default function PlayerGroupFilter({ playerGroups, selectedIds, onChange }: PlayerGroupFilterProps) {
  const { open, setOpen, containerRef } = usePopover();
  const options = [
    ...playerGroups.map(group => ({
      id: group.id,
      name: group.name,
      dotClass: (GROUP_COLORS[group.color] ?? GROUP_COLORS.zinc).bg,
    })),
    { id: null, name: 'Ungrouped', dotClass: 'border border-dashed border-zinc-500' },
  ];

  function toggle(id: number | null) {
    onChange(selectedIds.includes(id) ? selectedIds.filter(selected => selected !== id) : [...selectedIds, id]);
  }

  return (
    <div ref={containerRef} className='relative'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen(isOpen => !isOpen)}
        className='flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500'
      >
        <span>Player Groups{selectedIds.length > 0 && ` (${selectedIds.length})`}</span>
        <span aria-hidden className='text-zinc-500'>▾</span>
      </button>
      {open && (
        <ul className='absolute left-0 top-full z-20 mt-1 max-h-60 w-56 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-lg'>
          {options.map(option => {
            const isSelected = selectedIds.includes(option.id);
            return (
              <li key={option.id ?? 'ungrouped'}>
                <button
                  type='button'
                  aria-pressed={isSelected}
                  onClick={() => toggle(option.id)}
                  className={clsx(
                    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-zinc-800',
                    isSelected ? 'font-medium text-zinc-100' : 'text-zinc-300',
                  )}
                >
                  <span className={clsx('h-2 w-2 shrink-0 rounded-full', option.dotClass)} />
                  <span className='truncate'>{option.name}</span>
                  {isSelected && <span aria-hidden className='ml-auto text-emerald-400'>✓</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
