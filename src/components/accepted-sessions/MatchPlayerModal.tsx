"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import PlayerCombobox, { isNewPlayer, type ComboboxPlayer } from "@/components/ui/PlayerCombobox";
import type { AcceptedSessionClash, AcceptedSessionPlayer } from "@/types";

/** Why a saved Match shows as unmatched in this Shared Session. */
export function clashReason({ toPlayerName, alreadyPresent, alsoMatchedNames }: AcceptedSessionClash): string {
  if (alreadyPresent) return `matched to ${toPlayerName}, who is already in this session.`;
  const others = alsoMatchedNames.map((name) => `"${name}"`).join(" and ");
  return `matched to ${toPlayerName}, but so is ${others}.`;
}

interface Props {
  acceptedSessionId: number;
  player: AcceptedSessionPlayer;
  myPlayers: ComboboxPlayer[];
  /** What the user calls the other user, who recorded the Session. */
  recorderName: string;
  onClose: () => void;
}

/** Matches one Player of a Shared Session, or changes or removes the Match. */
export default function MatchPlayerModal({ acceptedSessionId, player, myPlayers, recorderName, onClose }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<ComboboxPlayer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<"save" | "remove" | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = sending !== null || refreshing;

  const { fromPlayerId, fromPlayerName, clash } = player;
  const currentId = player.toPlayerId ?? clash?.toPlayerId ?? null;
  const currentName = player.toPlayerName ?? clash?.toPlayerName ?? null;
  // Choosing the same Player again would succeed and change nothing.
  const isCurrent = selected !== null && selected.id === currentId;

  async function send(action: "save" | "remove", target: { toPlayerId: number | null } | { newPlayerName: string }) {
    setSending(action);
    setError(null);
    try {
      const res = await fetch(`/api/accepted-sessions/${acceptedSessionId}/link-player`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromPlayerId, ...target }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Failed to save the match.");
        return;
      }
      // One change can start or settle a clash on other rows, so they all come from the server again.
      startRefresh(() => {
        router.refresh();
        onClose();
      });
    } catch {
      setError("Failed to save the match.");
    } finally {
      setSending(null);
    }
  }

  function save() {
    if (busy || isCurrent) return;
    if (!selected) {
      setError("Choose one of your players, or create one.");
      return;
    }
    void send("save", isNewPlayer(selected) ? { newPlayerName: selected.name } : { toPlayerId: selected.id });
  }

  return (
    <Modal open onClose={onClose} title={`Match "${fromPlayerName}"`}>
      <div className="space-y-4">
        {clash ? (
          <p className="text-sm text-amber-400">
            Unmatched here: {clashReason(clash)} The match still counts in sessions from {recorderName} without this
            clash. If it is wrong, change or remove it.
          </p>
        ) : (
          currentName && (
            <p className="text-sm text-zinc-400">
              Matched to <span className="font-medium text-zinc-100">{currentName}</span>.
            </p>
          )
        )}

        <div>
          <p className="mb-2 text-sm text-zinc-400">
            {currentName ? "Which other player of yours is this?" : "Which of your players is this?"}
          </p>
          <PlayerCombobox players={myPlayers} value={selected} onChange={setSelected} onConfirm={save} inSheet />
          {isCurrent && <p className="mt-2 text-xs text-zinc-400">Already matched to {currentName}.</p>}
          {error && <p role="alert" className="mt-2 text-xs text-red-400">{error}</p>}
        </div>

        <p className="text-xs text-zinc-500">
          This applies to every session from {recorderName}, not just this one.
        </p>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {currentId !== null && (
            <Button
              variant="danger"
              size="sm"
              className="mr-auto"
              onClick={() => void send("remove", { toPlayerId: null })}
              disabled={busy}
            >
              {sending === "remove" ? "Removing…" : "Remove match"}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={busy || isCurrent}>
            {sending === "save" || (refreshing && selected) ? "Saving…" : "Match"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
