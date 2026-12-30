'use client';

import Input from '@/components/ui/Input';
import { useDebouncedDraft } from '@/hooks/useDebouncedDraft';

interface SessionSearchBoxProps {
  /** The search currently applied, if any. */
  text: string | undefined;
  onChange: (text: string | undefined) => void;
}

export default function SessionSearchBox({ text, onChange }: SessionSearchBoxProps) {
  const [draft, setDraft] = useDebouncedDraft(text, onChange);

  function clear() {
    setDraft('');
    // Apply at once rather than waiting out the debounce.
    onChange(undefined);
  }

  return (
    <div className='relative min-w-0 flex-1'>
      <Input
        type='search'
        aria-label='Search notes and location'
        placeholder='Search notes and location...'
        value={draft}
        onChange={e => setDraft(e.target.value)}
        // The browser's own clear button is hidden in favour of ours.
        className='w-full pr-9 [&::-webkit-search-cancel-button]:appearance-none'
      />
      {draft !== '' && (
        <button
          type='button'
          aria-label='Clear search'
          onClick={clear}
          className='absolute inset-y-0 right-0 flex w-9 items-center justify-center text-zinc-500 transition-colors hover:text-zinc-200'
        >
          <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='currentColor' className='h-4 w-4' aria-hidden='true'>
            <path d='M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z' />
          </svg>
        </button>
      )}
    </div>
  );
}
