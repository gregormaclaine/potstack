import { useEffect, useEffectEvent, useState } from 'react';

const DEBOUNCE_MS = 300;

/**
 * Holds what the user is typing into a filter, and applies it shortly after they stop.
 * Blank input applies as undefined, meaning no filter.
 */
export function useDebouncedDraft(
  applied: string | undefined,
  onApply: (value: string | undefined) => void,
): [draft: string, setDraft: (draft: string) => void] {
  const [draft, setDraft] = useState(applied ?? '');
  const [syncedValue, setSyncedValue] = useState(applied);

  const draftValue = draft.trim() || undefined;

  // Follow changes made elsewhere (a removed chip, the back button), but leave the draft alone when it
  // already says the same thing, so that a trailing space survives while the user is still typing.
  if (applied !== syncedValue) {
    setSyncedValue(applied);
    if (applied !== draftValue) setDraft(applied ?? '');
  }

  const applyDraft = useEffectEvent(() => onApply(draftValue));

  useEffect(() => {
    if (draftValue === applied) return;
    const timer = setTimeout(() => applyDraft(), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draftValue, applied]);

  return [draft, setDraft];
}
