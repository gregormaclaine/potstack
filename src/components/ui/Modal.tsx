"use client";

import { useEffect, useRef } from "react";
import { clsx } from "clsx";
import { useBottomSheet } from "@/hooks/useBottomSheet";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
}

/** Centred on desktop; a bottom sheet below the `sm` breakpoint. */
export default function Modal({
  open,
  onClose,
  title,
  children,
  className,
}: ModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  useBottomSheet(open, containerRef);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    // On phones: above the impersonation banner (z-50) as well as the top and tab
    // bars, and no margin from a caller's `space-y-*`, which would lift the sheet.
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex items-center justify-center max-sm:z-60 max-sm:m-0 max-sm:items-end max-sm:pb-[var(--keyboard-inset,0px)]"
      aria-modal="true"
      role="dialog"
      aria-labelledby="modal-title"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm max-sm:touch-none"
        onClick={onClose}
      />
      <div
        className={clsx(
          "relative z-10 w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-6 shadow-xl",
          "max-sm:max-h-[min(90dvh,calc(var(--visible-height,100dvh)-1rem))] max-sm:max-w-none max-sm:scroll-py-6 max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-safe-6 max-sm:motion-safe:animate-sheet-in",
          className
        )}
      >
        <h2
          id="modal-title"
          className="mb-4 text-lg font-semibold text-zinc-100"
        >
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
