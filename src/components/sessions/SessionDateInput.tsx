'use client';

import { useDebouncedDraft } from './useDebouncedDraft';

interface SessionDateInputProps {
  label: string;
  /** The day currently applied as `YYYY-MM-DD`, if any. */
  day: string | undefined;
  min?: string;
  max?: string;
  onChange: (day: string | undefined) => void;
}

export default function SessionDateInput({ label, day, min, max, onChange }: SessionDateInputProps) {
  // Typing a year passes through valid dates such as 0002-03-01, so wait for the user to finish.
  const [draft, setDraft] = useDebouncedDraft(day, onChange);

  return (
    <label className='flex items-center gap-2 text-xs text-zinc-500'>
      {label}
      <input
        type='date'
        value={draft}
        min={min}
        max={max}
        onChange={e => setDraft(e.target.value)}
        className='scheme-dark rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 transition-colors focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500'
      />
    </label>
  );
}
