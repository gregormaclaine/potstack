'use client';

import clsx from 'clsx';
import { getGroupColor } from '@/components/players/PlayerList';
import { FILTER_TRIGGER_CLASS, filterOptionClass } from '@/components/ui/filterClasses';
import { usePopover } from '@/hooks/usePopover';
import { UNGROUPED_PARAM } from '@/lib/session-filtering';
import type { PlayerGroup } from '@/types';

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
      dotClass: getGroupColor(group.color).bg,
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
        className={FILTER_TRIGGER_CLASS}
      >
        <span>Player Groups{selectedIds.length > 0 && ` (${selectedIds.length})`}</span>
        <span aria-hidden className='text-zinc-500'>▾</span>
      </button>
      {open && (
        <ul className='absolute left-0 top-full z-20 mt-1 max-h-60 w-56 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-lg'>
          {options.map(option => {
            const isSelected = selectedIds.includes(option.id);
            return (
              <li key={option.id ?? UNGROUPED_PARAM}>
                <button
                  type='button'
                  aria-pressed={isSelected}
                  onClick={() => toggle(option.id)}
                  className={filterOptionClass(isSelected)}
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
