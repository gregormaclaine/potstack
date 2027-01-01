"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import PlayerCombobox, { isNewPlayer, type ComboboxPlayer } from "@/components/ui/PlayerCombobox";
import { formatDate } from "@/lib/formatters";
import { matchRefusalMessage } from "@/lib/matchRefusalMessage";
import type { MatchClash, MatchPlayer, MatchRefusal, MatchRow, MatchSuggestion } from "@/lib/matching";

/** An unsaved choice: a Player of the user's, a new one as `isNewPlayer` tells, or null to remove the Match. */
export type DraftTarget = ComboboxPlayer | null;

interface MatchPlayerRowProps {
  row: MatchRow;
  ownPlayers: MatchPlayer[];
  otherUsername: string;
  /** The unsaved choice for this Player, or undefined if there is none. */
  target: DraftTarget | undefined;
  refusal: MatchRefusal | undefined;
  /** A name left typed but not picked when the user tried to save. */
  unpickedName: string | undefined;
  /** Given undefined to go back to what is saved. */
  onChoose: (target: DraftTarget | undefined) => void;
  /** Given what is typed and not picked yet, or an empty string once it is dropped. */
  onType: (text: string) => void;
}

function suggestionReason(reason: MatchSuggestion["reason"], otherUsername: string): string {
  switch (reason) {
    case "their_match":
      return `@${otherUsername} matched them`;
    case "same_name":
      return "same name";
    case "partial_name":
      return "similar name";
  }
}

const MAX_CLASH_DATES = 3;

function clashMessage(clash: MatchClash, row: MatchRow, otherUsername: string): string {
  const who = clash.with === "recorder" ? `@${otherUsername}` : `"${clash.with.name}"`;
  const dates = clash.sessions.slice(0, MAX_CLASH_DATES).map((session) => formatDate(session.date)).join(", ");
  const more = clash.sessions.length - MAX_CLASH_DATES;
  const when = more > 0 ? `${dates} and ${more} more` : dates;
  // A Match gives way wherever it clashes, while an account stands.
  const effect = row.status === "account" ? "" : ` "${row.playerName}" shows as unmatched there.`;
  return `Clashes with ${who}, who is the same player of yours in the same session (${when}).${effect}`;
}

export default function MatchPlayerRow({
  row,
  ownPlayers,
  otherUsername,
  target,
  refusal,
  unpickedName,
  onChoose,
  onType,
}: MatchPlayerRowProps) {
  const [changing, setChanging] = useState(false);
  const savedPlayer = row.status === "unmatched" ? null : row.player;

  function pick(player: ComboboxPlayer | null) {
    // The combobox gives null while the user is still typing, which is not a choice yet.
    if (!player) return;
    onChoose(player.id === savedPlayer?.id ? undefined : player);
    setChanging(false);
  }

  function cancelChange() {
    onType("");
    setChanging(false);
  }

  function renderChoice() {
    if (changing || (row.status === "unmatched" && target === undefined)) {
      return (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <PlayerCombobox
              players={ownPlayers}
              value={null}
              onChange={pick}
              onType={onType}
              placeholder="Choose or add your player…"
              ariaLabel={`Your player for ${row.playerName}`}
              autoFocus={changing}
            />
          </div>
          {changing && <Button size="sm" variant="ghost" onClick={cancelChange}>Cancel</Button>}
        </div>
      );
    }

    if (target !== undefined) {
      return (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 text-sm">
            {target ? (
              <p className="break-words font-medium text-amber-300">{target.name}</p>
            ) : (
              <p className="text-amber-300">Match removed</p>
            )}
            <p className="text-xs text-zinc-500">{target && isNewPlayer(target) ? "New player, not saved yet" : "Not saved yet"}</p>
          </div>
          <div className="flex shrink-0">
            {target && <Button size="sm" variant="ghost" onClick={() => setChanging(true)}>Change</Button>}
            <Button size="sm" variant="ghost" onClick={() => onChoose(undefined)}>Undo</Button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="break-words font-medium text-emerald-400">{savedPlayer?.name}</p>
          {row.status === "account" && <p className="break-words text-xs text-zinc-500">@{row.username}</p>}
        </div>
        {row.status === "matched" && (
          <div className="flex shrink-0">
            <Button size="sm" variant="ghost" onClick={() => setChanging(true)}>Change</Button>
            <Button size="sm" variant="ghost" onClick={() => onChoose(null)}>Remove</Button>
          </div>
        )}
      </div>
    );
  }

  const suggestion = row.status === "unmatched" ? row.suggestion : null;
  const clashes = row.status === "unmatched" || target !== undefined ? [] : row.clashes;

  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 sm:flex-1">
          <p className="break-words font-medium text-zinc-100">{row.playerName}</p>
          <p className="text-xs text-zinc-500">
            {row.sessionCount} shared session{row.sessionCount !== 1 ? "s" : ""} · latest {formatDate(row.latestDate)}
          </p>
        </div>
        <div className="min-w-0 space-y-2 sm:w-72 sm:shrink-0">
          {renderChoice()}
          {suggestion && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-blue-800 px-3 py-1">
              <p className="min-w-0 break-words text-xs text-blue-300">
                Suggested: <span className="font-medium">{suggestion.player.name}</span>{" "}
                <span className="text-zinc-500">({suggestionReason(suggestion.reason, otherUsername)})</span>
              </p>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Accept ${suggestion.player.name} for ${row.playerName}`}
                onClick={() => onChoose(suggestion.player)}
              >
                Accept
              </Button>
            </div>
          )}
        </div>
      </div>
      {refusal && <p role="alert" className="mt-2 text-sm text-red-400">{matchRefusalMessage(refusal)}</p>}
      {unpickedName !== undefined && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          &ldquo;{unpickedName}&rdquo; isn&apos;t chosen yet. Pick a player or create one from the list, or clear the name.
        </p>
      )}
      {clashes.map((clash) => (
        <p key={clash.with === "recorder" ? "recorder" : clash.with.id} className="mt-2 text-xs text-amber-400">
          {clashMessage(clash, row, otherUsername)}
        </p>
      ))}
    </li>
  );
}
