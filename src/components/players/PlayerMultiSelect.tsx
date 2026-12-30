"use client";

import { useState, useMemo } from "react";
import { FILTER_CHIP_CLASS, FILTER_CHIP_REMOVE_CLASS } from "@/components/ui/filterClasses";
import { usePopover } from "@/hooks/usePopover";

export interface PlayerOption {
  id: number;
  name: string;
}

interface PlayerMultiSelectProps {
  /** Every Player that may be shown, whether as a chip or as an option. */
  players: PlayerOption[];
  selectedIds: number[];
  onChange: (selectedIds: number[]) => void;
  /** Players not to offer as options. Selected Players are always left out. */
  excludeIds?: number[];
  /** Text of the button that opens the picker. */
  label?: string;
  /** Whether to draw a removable chip for each selected Player. Turn off when the caller draws its own. */
  showChips?: boolean;
}

export default function PlayerMultiSelect({
  players,
  selectedIds,
  onChange,
  excludeIds,
  label = "+ Add players",
  showChips = true,
}: PlayerMultiSelectProps) {
  const [query, setQuery] = useState("");
  const { open, setOpen, containerRef } = usePopover(() => setQuery(""));

  const options = useMemo(() => {
    const unavailable = new Set([...selectedIds, ...(excludeIds ?? [])]);
    const needle = query.toLowerCase();
    return players
      .filter((p) => !unavailable.has(p.id) && p.name.toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [players, selectedIds, excludeIds, query]);

  function add(id: number) {
    onChange([...selectedIds, id]);
    setOpen(false);
    setQuery("");
  }

  function remove(id: number) {
    onChange(selectedIds.filter((selectedId) => selectedId !== id));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showChips && selectedIds.map((id) => {
        const p = players.find((pl) => pl.id === id);
        if (!p) return null;
        return (
          <span key={id} className={FILTER_CHIP_CLASS}>
            {p.name}
            <button
              type="button"
              aria-label={`Remove ${p.name}`}
              onClick={() => remove(id)}
              className={FILTER_CHIP_REMOVE_CLASS}
            >
              ×
            </button>
          </span>
        );
      })}
      <div ref={containerRef} className="relative">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-dashed border-zinc-600 px-3 py-1 text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-300 transition-colors"
        >
          {label}
        </button>
        {open && (
          <div className="absolute left-0 top-8 z-20 w-56 rounded-lg border border-zinc-700 bg-zinc-900 shadow-lg">
            <div className="p-2 border-b border-zinc-800">
              <input
                autoFocus
                type="text"
                placeholder="Search players..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-md bg-zinc-800 px-2 py-1.5 text-base sm:text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none"
              />
            </div>
            <ul className="max-h-48 overflow-y-auto py-1">
              {options.length === 0 && (
                <li className="px-3 py-2 text-xs text-zinc-600">No players found</li>
              )}
              {options.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => add(p.id)}
                    className="w-full px-3 py-1.5 text-left text-xs text-zinc-300 hover:bg-zinc-800 transition-colors"
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
