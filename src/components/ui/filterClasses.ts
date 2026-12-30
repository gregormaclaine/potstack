import clsx from 'clsx';

/** Button that opens a filter's popover. */
export const FILTER_TRIGGER_CLASS =
  'flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500';

/** Row in a filter's popover. */
export function filterOptionClass(isSelected: boolean): string {
  return clsx(
    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-zinc-800',
    isSelected ? 'font-medium text-zinc-100' : 'text-zinc-300',
  );
}

/** Removable chip for a selected value. */
export const FILTER_CHIP_CLASS =
  'flex items-center gap-1 rounded-full border border-zinc-600 bg-zinc-800 py-1 pl-3 pr-1.5 text-xs text-zinc-300';

export const FILTER_CHIP_REMOVE_CLASS = 'ml-1 text-zinc-500 transition-colors hover:text-red-400';
