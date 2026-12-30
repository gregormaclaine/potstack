'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';

/**
 * Open state of a popover that closes on Escape or a press outside the element holding `containerRef`.
 * `onDismiss` runs when it is closed in either of those ways.
 */
export function usePopover(onDismiss?: () => void) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const dismiss = useEffectEvent(() => {
    setOpen(false);
    onDismiss?.();
  });

  useEffect(() => {
    if (!open) return;
    function handleMouseDown(e: MouseEvent) {
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) dismiss();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') dismiss();
    }
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return { open, setOpen, containerRef };
}
