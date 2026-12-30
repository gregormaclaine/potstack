"use client";

import { useState, useMemo, useEffect, useRef } from "react";

interface PlayerOption {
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
}

export default function PlayerMultiSelect({
  players,
  selectedIds,
  onChange,
  excludeIds,
}: PlayerMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);

  const options = useMemo(() => {
    const unavailable = new Set([...selectedIds, ...(excludeIds ?? [])]);
    const needle = query.toLowerCase();
    return players
      .filter((p) => !unavailable.has(p.id) && p.name.toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [players, selectedIds, excludeIds, query]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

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
      {selectedIds.map((id) => {
        const p = players.find((pl) => pl.id === id);
        if (!p) return null;
        return (
          <span key={id} className="flex items-center gap-1 rounded-full border border-zinc-600 bg-zinc-800 pl-3 pr-1.5 py-1 text-xs text-zinc-300">
            {p.name}
            <button
              type="button"
              onClick={() => remove(id)}
              className="ml-1 text-zinc-500 hover:text-red-400 transition-colors"
            >
              ×
            </button>
          </span>
        );
      })}
      <div ref={pickerRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-dashed border-zinc-600 px-3 py-1 text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-300 transition-colors"
        >
          + Add players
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
                className="w-full rounded-md bg-zinc-800 px-2 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none"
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
