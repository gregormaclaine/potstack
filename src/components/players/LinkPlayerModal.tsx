"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import BackfillShareTickBox from "@/components/invites/BackfillShareTickBox";
import { countPastSessions } from "@/lib/backfillShare";
import { USERNAME_FIELD_PROPS } from "@/lib/usernameField";
import type { PlayerLinkSummary } from "@/types";

interface LinkPlayerModalProps {
  player: { id: number; name: string };
  existingLink?: PlayerLinkSummary;
  onClose: () => void;
  onLinked: (link: PlayerLinkSummary) => void;
  onUnlinked: (playerId: number) => void;
  /** Opens the Match page in a new tab, for where leaving would lose unsaved work. */
  matchInNewTab?: boolean;
}

export default function LinkPlayerModal({
  player,
  existingLink,
  onClose,
  onLinked,
  onUnlinked,
  matchInNewTab = false,
}: LinkPlayerModalProps) {
  const [username, setUsername] = useState(existingLink?.linkedUsername ?? "");
  const [searchResult, setSearchResult] = useState<{ id: number; username: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [sending, setSending] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  /** The user's own Matches through this link and who is left, or null while unknown. */
  const [matchCounts, setMatchCounts] = useState<{ matched: number; unmatched: number } | null>(null);
  const [checkingUnlink, setCheckingUnlink] = useState(false);
  const [confirmingUnlink, setConfirmingUnlink] = useState(false);
  const [backfillEligibleCount, setBackfillEligibleCount] = useState(0);
  const [confirmingBackfill, setConfirmingBackfill] = useState(false);
  const [sendingBackfill, setSendingBackfill] = useState(false);
  const [backfillSentCount, setBackfillSentCount] = useState<number | null>(null);
  const [requestEligibleCount, setRequestEligibleCount] = useState(0);
  const [backfillOnAccept, setBackfillOnAccept] = useState(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasLink = !!existingLink;
  const isPending = existingLink?.status === "PENDING";
  const isAccepted = existingLink?.status === "ACCEPTED";
  const isRejected = existingLink?.status === "REJECTED";

  /** What an accepted link offers now: who is left to Match, what unlinking would lose, and past Sessions to Share. */
  const loadDetails = useCallback(async (linkId: number) => {
    try {
      const res = await fetch(`/api/links/${linkId}`);
      if (!res.ok) throw new Error(`Link details failed with ${res.status}`);
      const d: { matchedCount: number; unmatchedCount: number; backfillEligibleCount: number } = await res.json();
      setMatchCounts({ matched: d.matchedCount, unmatched: d.unmatchedCount });
      setBackfillEligibleCount(d.backfillEligibleCount);
      return d;
    } catch {
      // Left unknown, so that unlinking still warns.
      setMatchCounts(null);
      return null;
    }
  }, []);

  const acceptedLinkId = isAccepted ? existingLink?.id : undefined;
  useEffect(() => {
    if (acceptedLinkId === undefined) return;
    // Read again on coming back to this tab, since the Match page can be open in another.
    const refresh = () => {
      if (document.visibilityState === "visible") void loadDetails(acceptedLinkId);
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [acceptedLinkId, loadDetails]);

  // When requesting a link, how many Sessions a Backfill Share would hold right now,
  // so the tick box can say what it offers. It stays hidden if this fails.
  useEffect(() => {
    if (hasLink) return;
    fetch(`/api/players/${player.id}/backfill-share`)
      .then((r) => r.json())
      .then((d: { eligibleCount?: number }) => setRequestEligibleCount(d.eligibleCount ?? 0))
      .catch(() => setRequestEligibleCount(0));
  }, [hasLink, player.id]);

  useEffect(() => {
    if (hasLink) return;
    if (!username.trim()) {
      setSearchResult(null);
      setNotFound(false);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      setNotFound(false);
      try {
        const res = await fetch(`/api/users/search?username=${encodeURIComponent(username.trim())}`);
        const data = await res.json();
        const match = data.users?.find(
          (u: { id: number; username: string }) =>
            u.username.toLowerCase() === username.trim().toLowerCase()
        ) ?? null;
        setSearchResult(match ?? null);
        setNotFound(!match && username.trim().length > 0);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [username, hasLink]);

  async function sendRequest() {
    if (!searchResult) return;
    setError("");
    setSending(true);
    try {
      const res = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          linkedUsername: searchResult.username,
          // Only a box the user could see counts as a choice.
          backfillShare: requestEligibleCount > 0 && backfillOnAccept,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to send link request");
        return;
      }
      onLinked({
        id: data.link.id,
        status: "PENDING",
        linkedUsername: searchResult.username,
        playerId: player.id,
      });
      onClose();
    } finally {
      setSending(false);
    }
  }

  async function cancelLink() {
    if (!existingLink) return;
    setError("");
    setCancelling(true);
    try {
      const res = await fetch(`/api/links/${existingLink.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to cancel link");
        return;
      }
      onUnlinked(player.id);
      onClose();
    } finally {
      setCancelling(false);
    }
  }

  /** Unlinks at once only if that is sure to lose no Match, going by what is saved now. */
  async function startUnlink() {
    if (!existingLink) return;
    setCheckingUnlink(true);
    const details = await loadDetails(existingLink.id);
    setCheckingUnlink(false);
    if (details?.matchedCount === 0) await cancelLink();
    else setConfirmingUnlink(true);
  }

  async function sendBackfillShare() {
    if (!existingLink) return;
    setError("");
    setSendingBackfill(true);
    try {
      const res = await fetch(`/api/links/${existingLink.id}/backfill-share`, { method: "POST" });
      const data: { sessionCount?: number; error?: string } = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to share past sessions");
        return;
      }
      // Those Sessions now have Session Invites, so there is nothing left to offer.
      setBackfillSentCount(data.sessionCount ?? 0);
      setBackfillEligibleCount(0);
      setConfirmingBackfill(false);
    } finally {
      setSendingBackfill(false);
    }
  }

  const canBackfill = isAccepted && backfillEligibleCount > 0;

  const statusBadge = hasLink ? (
    <span
      className={
        isPending
          ? "rounded-full bg-yellow-600/20 px-2 py-0.5 text-xs font-medium text-yellow-400"
          : isAccepted
          ? "rounded-full bg-emerald-600/20 px-2 py-0.5 text-xs font-medium text-emerald-400"
          : "rounded-full bg-red-600/20 px-2 py-0.5 text-xs font-medium text-red-400"
      }
    >
      {isPending ? "Pending" : isAccepted ? "Linked" : "Rejected"}
    </span>
  ) : null;

  return (
    <Modal open title={`Link ${player.name} to an account`} onClose={onClose}>
      {hasLink ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2">
            <span className="text-sm text-zinc-300">@{existingLink!.linkedUsername}</span>
            {statusBadge}
          </div>
          {isRejected && (
            <p className="text-sm text-zinc-500">
              The link request was rejected. Cancel it to send a new request.
            </p>
          )}
          {isAccepted && (
            <p className="text-sm text-zinc-500">
              This player is linked to <span className="text-zinc-300">@{existingLink!.linkedUsername}</span>. Unlinking will stop future session invites from being sent.
            </p>
          )}
          {isAccepted && !confirmingUnlink && (
            <Link
              href={`/links/${existingLink!.id}/matches`}
              target={matchInNewTab ? "_blank" : undefined}
              className="flex items-center justify-between gap-3 rounded-lg border border-zinc-700 bg-zinc-800/50 px-3 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800"
            >
              <span>
                Match players
                {matchCounts !== null && matchCounts.unmatched > 0 && (
                  <span className="ml-2 text-blue-300">{matchCounts.unmatched} unmatched</span>
                )}
              </span>
              <span aria-hidden="true" className="text-zinc-500">→</span>
            </Link>
          )}
          {isAccepted && confirmingUnlink && (
            <p className="text-sm text-amber-400">
              {matchCounts === null ? (
                "Any players you have matched"
              ) : (
                <span className="font-medium">
                  {matchCounts.matched} player{matchCounts.matched !== 1 ? "s" : ""} you have matched
                </span>
              )}{" "}
              will become unmatched in past sessions from @{existingLink!.linkedUsername}. Those sessions stay in your
              list, but you won&apos;t be able to match players in them.
            </p>
          )}
          {canBackfill && !confirmingBackfill && !confirmingUnlink && (
            <Button variant="secondary" className="w-full" onClick={() => setConfirmingBackfill(true)}>
              Share {countPastSessions(backfillEligibleCount)}
            </Button>
          )}
          {canBackfill && confirmingBackfill && (
            <div className="space-y-3 rounded-lg border border-zinc-700 bg-zinc-800/50 px-3 py-3">
              <p className="text-sm text-zinc-300">
                Share {countPastSessions(backfillEligibleCount)} with{" "}
                <span className="font-medium text-zinc-100">@{existingLink!.linkedUsername}</span>?
                They&apos;ll get one notification for all of them.
              </p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" disabled={sendingBackfill} onClick={() => setConfirmingBackfill(false)}>
                  Back
                </Button>
                <Button size="sm" loading={sendingBackfill} onClick={sendBackfillShare}>
                  Confirm
                </Button>
              </div>
            </div>
          )}
          {isAccepted && backfillSentCount !== null && backfillSentCount > 0 && (
            <p className="text-sm text-emerald-400">
              Shared {countPastSessions(backfillSentCount)} with @{existingLink!.linkedUsername}.
            </p>
          )}
          {isAccepted && backfillSentCount === 0 && (
            <p className="text-sm text-zinc-500">There were no past sessions left to share.</p>
          )}
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Close</Button>
            {(isPending || isRejected) && (
              <Button variant="danger" loading={cancelling} onClick={cancelLink}>
                Cancel Request
              </Button>
            )}
            {isAccepted && !confirmingUnlink && (
              <Button
                variant="danger"
                loading={checkingUnlink || cancelling}
                onClick={startUnlink}
              >
                Unlink
              </Button>
            )}
            {isAccepted && confirmingUnlink && (
              <>
                <Button variant="ghost" onClick={() => setConfirmingUnlink(false)}>Back</Button>
                <Button variant="danger" loading={cancelling} onClick={cancelLink}>
                  Confirm Unlink
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-zinc-400">
            Enter the exact username of the account to link to <span className="font-medium text-zinc-200">{player.name}</span>.
          </p>
          <div className="space-y-2">
            <Input
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && searchResult) sendRequest(); }}
              autoFocus
              autoComplete="off"
              {...USERNAME_FIELD_PROPS}
              enterKeyHint="send"
            />
            {searching && <p className="text-xs text-zinc-500">Searching…</p>}
            {searchResult && !searching && (
              <p className="text-xs text-emerald-400">Found: @{searchResult.username}</p>
            )}
            {notFound && !searching && (
              <p className="text-xs text-red-400">No user found with that username.</p>
            )}
          </div>
          {requestEligibleCount > 0 && (
            <BackfillShareTickBox sessionCount={requestEligibleCount} checked={backfillOnAccept} onChange={setBackfillOnAccept}>
              with them once they accept
            </BackfillShareTickBox>
          )}
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button
              disabled={!searchResult}
              loading={sending}
              onClick={sendRequest}
            >
              Send Link Request
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
