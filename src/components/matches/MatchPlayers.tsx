"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import MatchPlayerRow, { type DraftTarget } from "@/components/matches/MatchPlayerRow";
import Button from "@/components/ui/Button";
import { isNewPlayer } from "@/components/ui/PlayerCombobox";
import Skeleton from "@/components/ui/Skeleton";
import {
  listPlayersToMatch,
  type MatchChange,
  type MatchRefusal,
  type MatchRow,
  type MatchState,
} from "@/lib/matching";

interface LoadedMatches {
  otherUsername: string;
  state: MatchState;
}

type View =
  | { status: "loading" }
  | { status: "error"; message: string; canRetry: boolean }
  | ({ status: "ready" } & LoadedMatches);

/** The user's unsaved choices, by the other user's Player. */
type Draft = Map<number, DraftTarget>;

const SECTIONS: { status: MatchRow["status"]; title: string }[] = [
  { status: "unmatched", title: "Unmatched" },
  { status: "matched", title: "Matched" },
  { status: "account", title: "Linked through their account" },
];

async function loadMatches(linkId: number): Promise<View> {
  const failed: View = { status: "error", message: "Couldn't load these players.", canRetry: true };
  try {
    const res = await fetch(`/api/links/${linkId}/matches`);
    if (res.status === 400) {
      return { status: "error", message: "This player link hasn't been accepted yet.", canRetry: false };
    }
    if (res.status === 403 || res.status === 404) {
      return { status: "error", message: "This player link no longer exists, or isn't yours.", canRetry: false };
    }
    if (!res.ok) return failed;
    const data: LoadedMatches = await res.json();
    return { status: "ready", ...data };
  } catch {
    return failed;
  }
}

function toChanges(draft: Draft): MatchChange[] {
  return [...draft].map(([fromPlayerId, target]) => ({
    fromPlayerId,
    target: target === null ? null : isNewPlayer(target) ? { newName: target.name } : { playerId: target.id },
  }));
}

/** Drops what was said about a Player whose choice has changed, and about those refused because of it. */
function withoutRefusalsAbout(refusals: MatchRefusal[], playerId: number): MatchRefusal[] {
  return refusals.filter(
    (refusal) =>
      refusal.fromPlayerId !== playerId &&
      !(
        refusal.reason === "taken" &&
        refusal.clashes.some((clash) => clash.with !== "recorder" && clash.with.id === playerId)
      ),
  );
}

export default function MatchPlayers({ linkId }: { linkId: number }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ status: "loading" });
  const [draft, setDraft] = useState<Draft>(new Map());
  /** Names typed on a row but not picked, which a Save would lose. */
  const [typed, setTyped] = useState<Map<number, string>>(new Map());
  /** Set once a Save is held back for them, until something changes. */
  const [showUnpicked, setShowUnpicked] = useState(false);
  const [refusals, setRefusals] = useState<MatchRefusal[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saveCount, setSaveCount] = useState(0);

  useEffect(() => {
    let ignore = false;
    loadMatches(linkId).then((loaded) => {
      if (!ignore) setView(loaded);
    });
    return () => { ignore = true; };
  }, [linkId]);

  async function retry() {
    setView({ status: "loading" });
    setView(await loadMatches(linkId));
  }

  function choose(playerId: number, target: DraftTarget | undefined) {
    setDraft((prev) => {
      const next = new Map(prev);
      if (target === undefined) next.delete(playerId);
      else next.set(playerId, target);
      return next;
    });
    setRefusals((prev) => withoutRefusalsAbout(prev, playerId));
    type(playerId, "");
  }

  function type(playerId: number, text: string) {
    setTyped((prev) => {
      const next = new Map(prev);
      if (text.trim() === "") next.delete(playerId);
      else next.set(playerId, text.trim());
      return next;
    });
    setShowUnpicked(false);
    setError("");
    setSaved(false);
  }

  function discard() {
    setDraft(new Map());
    setRefusals([]);
    setShowUnpicked(false);
    setError("");
  }

  async function save() {
    if (typed.size > 0) {
      setShowUnpicked(true);
      setError("Nothing was saved. Some names are typed but not chosen; they are marked in red.");
      return;
    }
    setSaving(true);
    setError("");
    setRefusals([]);
    try {
      const res = await fetch(`/api/links/${linkId}/matches`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes: toChanges(draft) }),
      });
      if (!res.ok) {
        const data: { error?: string; refusals?: MatchRefusal[] } = await res.json();
        setRefusals(data.refusals ?? []);
        setError(data.refusals ? "Nothing was saved. Fix the choices marked in red and save again." : data.error ?? "Couldn't save.");
        return;
      }
      // The draft stays on screen until the saved Matches can take its place.
      const loaded = await loadMatches(linkId);
      setDraft(new Map());
      setView(
        loaded.status === "error"
          ? { ...loaded, message: "Your matches were saved, but the page couldn't be refreshed." }
          : loaded,
      );
      setSaved(true);
      setSaveCount((count) => count + 1);
      router.refresh();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (view.status === "loading") return <MatchPlayersSkeleton />;

  if (view.status === "error") {
    return (
      <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-8 text-center">
        <p role="alert" className="text-sm text-zinc-400">{view.message}</p>
        {view.canRetry && (
          <Button variant="secondary" size="sm" className="mt-4" onClick={retry}>Try again</Button>
        )}
      </div>
    );
  }

  const { otherUsername, state } = view;
  const rows = listPlayersToMatch(state, toChanges(draft));
  const refusalFor = new Map(refusals.map((refusal) => [refusal.fromPlayerId, refusal]));
  const suggested = rows.flatMap((row) =>
    row.status === "unmatched" && row.suggestion ? [{ playerId: row.playerId, player: row.suggestion.player }] : [],
  );

  function acceptAll() {
    // These can all be saved alongside the draft, so no refusal on show is made worse.
    for (const { playerId, player } of suggested) choose(playerId, player);
  }

  if (rows.length === 0) {
    return (
      <p className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-8 text-center text-sm text-zinc-400">
        {state.sharedSessions.length === 0
          ? `You have no shared sessions from @${otherUsername} yet. Once you accept one, the players in it will appear here.`
          : `There is nobody to match: the sessions @${otherUsername} shared with you have no other players.`}
      </p>
    );
  }

  return (
    <>
      <p className="mt-2 text-sm text-zinc-400">
        Say which of your players each person in sessions from{" "}
        <span className="text-zinc-300">@{otherUsername}</span> is. A match applies to every session they share with
        you, past and future. You can leave anyone unmatched.
      </p>

      {/* Disabled during a Save, as a choice made then would be lost when the saved Matches load. */}
      <fieldset disabled={saving} className="mt-6 min-w-0 space-y-6">
        {suggested.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-blue-800 bg-blue-950/30 px-4 py-3">
            <p className="text-sm text-blue-300">
              {suggested.length} suggestion{suggested.length !== 1 ? "s" : ""}. Nothing is matched until you save.
            </p>
            <Button size="sm" variant="secondary" onClick={acceptAll}>
              Accept {suggested.length === 1 ? "suggestion" : `all ${suggested.length}`}
            </Button>
          </div>
        )}

        {SECTIONS.map(({ status, title }) => {
          const sectionRows = rows.filter((row) => row.status === status);
          if (sectionRows.length === 0) return null;
          return (
            <section key={status} aria-labelledby={`matches-${status}`}>
              <h2 id={`matches-${status}`} className="mb-2 text-sm font-semibold text-zinc-300">
                {title} <span className="font-normal text-zinc-500">({sectionRows.length})</span>
              </h2>
              {/* Not `overflow-hidden`, which would clip the Player dropdown. */}
              <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
                {sectionRows.map((row) => (
                  <MatchPlayerRow
                    // A fresh row after each Save, so none is left open for a change.
                    key={`${saveCount}-${row.playerId}`}
                    row={row}
                    ownPlayers={state.ownPlayers}
                    otherUsername={otherUsername}
                    target={draft.get(row.playerId)}
                    refusal={refusalFor.get(row.playerId)}
                    unpickedName={showUnpicked ? typed.get(row.playerId) : undefined}
                    onChoose={(target) => choose(row.playerId, target)}
                    onType={(text) => type(row.playerId, text)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </fieldset>

      {(draft.size > 0 || saved) && (
        // Under an open Player dropdown (z-30), and on phones clear of the tab bar.
        <div className="sticky bottom-tab-bar z-20 mt-6 pb-2 sm:bottom-0 sm:pb-safe-4">
          <div
            className={clsx(
              "flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-zinc-900 px-4 py-3 shadow-lg",
              error ? "border-red-800" : "border-zinc-700",
            )}
          >
            {error ? (
              <p role="alert" className="min-w-0 flex-1 basis-48 text-sm text-red-400">{error}</p>
            ) : (
              <p role="status" className={clsx("text-sm", draft.size > 0 ? "text-zinc-300" : "text-emerald-400")}>
                {draft.size > 0 ? `${draft.size} unsaved change${draft.size !== 1 ? "s" : ""}` : "Matches saved."}
              </p>
            )}
            {draft.size > 0 && (
              <div className="ml-auto flex gap-2">
                <Button variant="ghost" disabled={saving} onClick={discard}>Discard</Button>
                <Button loading={saving} onClick={save}>Save</Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function MatchPlayersSkeleton() {
  return (
    <div role="status" aria-label="Loading players" className="mt-2">
      <Skeleton className="h-4 w-full max-w-md" />
      <div className="mt-6 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-9 w-full sm:w-64" />
          </div>
        ))}
      </div>
    </div>
  );
}
