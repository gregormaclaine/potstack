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

  return (
    <Input
      type='search'
      aria-label='Search notes and location'
      placeholder='Search notes and location...'
      value={draft}
      onChange={e => setDraft(e.target.value)}
    />
  );
}
