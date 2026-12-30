'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { sessionsHref, type SessionCriteria } from '@/lib/session-filtering';

export interface SessionFilterState {
  /** What the user has asked for, including changes the server has not answered yet. */
  criteria: SessionCriteria;
  /** Applies a change to one or more filters. Set a filter to undefined to remove it. */
  change: (changes: Partial<Omit<SessionCriteria, 'page'>>) => void;
  clearAll: () => void;
  /** Changes on every "Clear all", so that controls can drop input they have not applied yet. */
  clearCount: number;
}

/** Holds the sessions page filters in the URL. Every change replaces the URL and returns to page 1. */
export function useSessionFilters(urlCriteria: SessionCriteria): SessionFilterState {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Building on the pending criteria stops two quick changes from undoing each other.
  const [criteria, setCriteria] = useOptimistic(urlCriteria);
  const [clearCount, setClearCount] = useState(0);

  function apply(next: SessionCriteria) {
    startTransition(() => {
      setCriteria(next);
      router.replace(sessionsHref(next), { scroll: false });
    });
  }

  return {
    criteria,
    change: changes => apply({ ...criteria, ...changes, page: 1 }),
    clearAll: () => {
      setClearCount(count => count + 1);
      apply({ page: 1 });
    },
    clearCount,
  };
}
