"use client";

import { useState } from "react";
import Badge from "@/components/ui/Badge";
import CurrencyValue from "@/components/ui/CurrencyValue";
import type { ComboboxPlayer } from "@/components/ui/PlayerCombobox";
import Tooltip from "@/components/ui/Tooltip";
import MatchPlayerModal, { clashReason } from "./MatchPlayerModal";
import type { AcceptedSessionPlayer } from "@/types";

interface Creator {
  username: string;
  playerName: string | null;
  buyIn: number;
  cashOut: number;
  profit: number;
}

interface Props {
  acceptedSessionId: number;
  players: AcceptedSessionPlayer[];
  myPlayers: ComboboxPlayer[];
  creator: Creator;
  /** False once the Shared Session's Player Link is deleted: a Player Equivalence needs a link to belong to. */
  canMatch: boolean;
}

export default function AcceptedSessionPlayerList({ acceptedSessionId, players, myPlayers, creator, canMatch }: Props) {
  const [matchingId, setMatchingId] = useState<number | null>(null);
  const matching = canMatch ? players.find((p) => p.fromPlayerId === matchingId) : undefined;

  const playersWithResults = players.filter((p) => p.buyIn !== null);
  const playersPresenceOnly = players.filter((p) => p.buyIn === null);

  function linkIcon(tooltip: string, label = "Linked Player") {
    return (
      <Tooltip label={label} content={tooltip} className="inline-flex cursor-default items-center">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3 text-emerald-400" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      </Tooltip>
    );
  }

  function renderPlayerName(p: AcceptedSessionPlayer) {
    const isMatched = p.resolvedVia === "equivalence";
    const tooltip = p.resolvedVia === "playerLink" && p.linkedUsername
      ? `@${p.linkedUsername}`
      : `Matched from "${p.fromPlayerName}"`;
    // One resolved through an account can't be Matched.
    const offerMatch = canMatch && p.resolvedVia !== "playerLink";
    const hasMatch = isMatched || p.clash !== null;

    return (
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="flex items-center gap-1.5">
            <span className="font-medium text-zinc-100">{p.toPlayerName ?? p.fromPlayerName}</span>
            {p.toPlayerName && linkIcon(tooltip, isMatched ? "Matched Player" : "Linked Player")}
          </span>
          {offerMatch && (
            <button
              type="button"
              onClick={() => setMatchingId(p.fromPlayerId)}
              aria-label={hasMatch ? `Change match for ${p.fromPlayerName}` : `Match ${p.fromPlayerName}`}
              className="rounded border border-zinc-700 px-2 py-0.5 text-xs text-zinc-400 hover:border-emerald-600 hover:text-emerald-400 transition-colors"
            >
              {hasMatch ? "Change match" : "Match"}
            </button>
          )}
        </div>
        {p.clash && <p className="mt-1 text-xs text-amber-400">Unmatched here: {clashReason(p.clash)}</p>}
      </div>
    );
  }

  return (
    <>
      {(playersWithResults.length > 0 || creator.buyIn != null) && (
        <div className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-zinc-300">Player Results</h2>
          <div className="overflow-hidden rounded-xl border border-zinc-800">
            <table className="w-full">
              <thead className="border-b border-zinc-800 bg-zinc-900">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Player</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-zinc-500">Buy-in</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-zinc-500">Cash-out</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-zinc-500">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800 bg-zinc-950">
                <tr>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-1.5">
                      <span className="font-medium text-zinc-100">{creator.playerName ?? `@${creator.username}`}</span>
                      {linkIcon(`@${creator.username}`)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-sm text-zinc-400"><CurrencyValue value={creator.buyIn} /></td>
                  <td className="px-4 py-3 text-right text-sm text-zinc-400"><CurrencyValue value={creator.cashOut} /></td>
                  <td className="px-4 py-3 text-right"><Badge value={creator.profit} /></td>
                </tr>
                {playersWithResults.map((p) => (
                  <tr key={p.fromPlayerId}>
                    <td className="px-4 py-3">{renderPlayerName(p)}</td>
                    <td className="px-4 py-3 text-right text-sm text-zinc-400"><CurrencyValue value={p.buyIn!} /></td>
                    <td className="px-4 py-3 text-right text-sm text-zinc-400"><CurrencyValue value={p.cashOut!} /></td>
                    <td className="px-4 py-3 text-right"><Badge value={p.profit!} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {playersPresenceOnly.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-zinc-300">Also Played</h2>
          <div className="flex flex-wrap gap-2">
            {playersPresenceOnly.map((p) => (
              <div
                key={p.fromPlayerId}
                className="rounded-2xl border border-zinc-700 bg-zinc-900 py-1 pl-3 pr-2 text-sm text-zinc-300"
              >
                {renderPlayerName(p)}
              </div>
            ))}
          </div>
        </div>
      )}

      {players.length === 0 && (
        <p className="mb-6 text-sm text-zinc-600">No players recorded for this session.</p>
      )}

      {matching && (
        <MatchPlayerModal
          acceptedSessionId={acceptedSessionId}
          player={matching}
          myPlayers={myPlayers}
          recorderName={creator.playerName ?? `@${creator.username}`}
          onClose={() => setMatchingId(null)}
        />
      )}
    </>
  );
}
