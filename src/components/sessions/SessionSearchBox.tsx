'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import Input from '@/components/ui/Input';

const DEBOUNCE_MS = 300;

interface SessionSearchBoxProps {
  /** The search currently applied, if any. */
  text: string | undefined;
  onChange: (text: string | undefined) => void;
}

export default function SessionSearchBox({ text, onChange }: SessionSearchBoxProps) {
  const [draft, setDraft] = useState(text ?? '');
  const [syncedText, setSyncedText] = useState(text);

  const draftText = draft.trim() || undefined;

  // Follow changes made elsewhere (a removed chip, the back button), but leave the draft alone when it
  // already says the same thing, so that a trailing space survives while the user is still typing.
  if (text !== syncedText) {
    setSyncedText(text);
    if (text !== draftText) setDraft(text ?? '');
  }

  const applyDraft = useEffectEvent(() => onChange(draftText));

  useEffect(() => {
    if (draftText === text) return;
    const timer = setTimeout(() => applyDraft(), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draftText, text]);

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
