"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import { AdminIdBadge, timeAgo } from "@/components/invites/notificationParts";
import { formatDate } from "@/lib/formatters";
import { useFormatCurrency } from "@/contexts/SettingsContext";
import {
  backfillShareIsGone,
  backfillShareNeedsReview,
  countPastSessions,
  type BackfillShareReviewRow,
  type BackfillShareSelection,
} from "@/lib/backfillShare";
import type { NotificationRow, BackfillShareReceivedData } from "@/types";

/** A row of a Backfill Share's review list as the API sends it, its date an ISO string. */
type BackfillShareReviewRowJson = Omit<BackfillShareReviewRow, "date"> & {
  date: string;
};

/**
 * A Backfill Share in its recipient's feed: Accept all, Decline all, or Review, which opens
 * the list of its Sessions to accept some of and decline the rest.
 */
export default function BackfillShareReceivedCard({
  notif,
  d,
  onReplace,
  isAdmin,
}: {
  notif: NotificationRow;
  d: BackfillShareReceivedData;
  onReplace: (n: NotificationRow) => void;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const { formatCurrency } = useFormatCurrency();
  const [loading, setLoading] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRows, setReviewRows] = useState<BackfillShareReviewRowJson[] | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [ticked, setTicked] = useState<Set<number>>(new Set());

  // Deleting the Player Link deletes its Backfill Shares, and deleting its Sessions empties
  // one: either way this Notification is left behind with nothing to answer.
  const exists = !backfillShareIsGone(notif.backfillShare);
  const pending = exists && notif.backfillShare?.status === "PENDING";

  /** Shows the card as a Backfill Share that no longer exists: its last Session went since the feed loaded. */
  function showAsGone() {
    setReviewOpen(false);
    onReplace({
      ...notif,
      backfillShare: notif.backfillShare ? { ...notif.backfillShare, sessionCount: 0 } : null,
    });
  }

  /** Reads the review list afresh, so a Session deleted since is gone from it. */
  async function fetchReview(): Promise<
    { ok: true; sessions: BackfillShareReviewRowJson[] } | { ok: false; error: string }
  > {
    const res = await fetch(`/api/backfill-shares/${notif.backfillShareId}`).catch(() => null);
    if (!res?.ok) {
      const failure: { error?: string } = (await res?.json().catch(() => ({}))) ?? {};
      return { ok: false, error: failure.error ?? "Could not load these shared sessions" };
    }
    const review: { sessions: BackfillShareReviewRowJson[] } = await res.json();
    return { ok: true, sessions: review.sessions };
  }

  /** Shows the review list with each row's starting tick. */
  function showReview(sessions: BackfillShareReviewRowJson[]) {
    setReviewRows(sessions);
    setTicked(new Set(sessions.filter((row) => row.ticked).map((row) => row.inviteId)));
    setReviewError("");
    setReviewOpen(true);
  }

  async function openReview() {
    if (!notif.backfillShareId) return;
    setReviewOpen(true);
    setReviewRows(null);
    setReviewError("");
    setError("");
    const review = await fetchReview();
    if (!review.ok) {
      setReviewError(review.error);
      return;
    }
    if (review.sessions.length === 0) {
      showAsGone();
      return;
    }
    showReview(review.sessions);
  }

  /**
   * Accepts the whole Backfill Share from the card, unless a Session in it is flagged as a
   * likely duplicate: then the review list opens instead, so a flagged Session is never
   * accepted without being seen.
   */
  async function acceptAll() {
    if (!notif.backfillShareId) return;
    setError("");
    setLoading("accept");
    const review = await fetchReview();
    if (!review.ok) {
      setLoading(null);
      setError(review.error);
      router.refresh();
      return;
    }
    if (review.sessions.length === 0) {
      setLoading(null);
      showAsGone();
      return;
    }
    if (backfillShareNeedsReview(review.sessions)) {
      setLoading(null);
      showReview(review.sessions);
      return;
    }
    await answer("all");
  }

  function toggle(inviteId: number) {
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(inviteId)) next.add(inviteId);
      return next;
    });
  }

  /** Accepts the selected Session Invites of the Backfill Share and declines the rest. */
  async function answer(selection: BackfillShareSelection) {
    if (!notif.backfillShareId) return;
    setError("");
    setLoading(selection === "all" || selection.length > 0 ? "accept" : "decline");
    try {
      const res = await fetch(`/api/backfill-shares/${notif.backfillShareId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept: selection }),
      });
      if (!res.ok) {
        const failure: { error?: string } = await res.json().catch(() => ({}));
        setReviewOpen(false);
        setError(failure.error ?? "Could not answer these shared sessions");
        // Answered elsewhere or gone: show the feed as it now is.
        router.refresh();
        return;
      }
      const result: { linkId: number; acceptedCount: number; totalCount: number } = await res.json();

      // Nothing was left in it to answer, so nothing was accepted or declined.
      if (result.totalCount === 0) {
        showAsGone();
        return;
      }
      if (result.acceptedCount > 0) {
        // This card is gone once answered, so the Sessions page is what says who is unmatched.
        router.push(`/sessions?matchLink=${result.linkId}`);
        router.refresh();
        return;
      }
      setReviewOpen(false);
      onReplace({
        ...notif,
        type: "backfill_share_answered_by_me",
        data: {
          type: "backfill_share_answered_by_me",
          otherUsername: d.senderUsername,
          acceptedCount: result.acceptedCount,
          totalCount: result.totalCount,
        },
        backfillShare: { status: "ANSWERED", sessionCount: result.totalCount },
      });
    } finally {
      setLoading(null);
    }
  }

  return (
    <li className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm text-zinc-300">
            <span className="font-medium text-zinc-100">@{d.senderUsername}</span> shared{" "}
            <span className={exists ? "text-zinc-200" : "text-zinc-500 line-through"}>
              {countPastSessions(d.sessionCount)}
            </span>{" "}
            with you
          </p>
          <p className="text-xs text-zinc-600 flex items-center gap-1.5">
            {timeAgo(notif.createdAt)}
            {isAdmin && <AdminIdBadge id={notif.id} />}
          </p>
        </div>
      </div>

      {pending && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" loading={loading === "decline"} disabled={loading !== null} onClick={() => answer([])}>Decline all</Button>
          <Button size="sm" variant="secondary" disabled={loading !== null} onClick={openReview}>Review</Button>
          <Button size="sm" loading={loading === "accept" && !reviewOpen} disabled={loading !== null} onClick={acceptAll}>Accept all</Button>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      {!exists && (
        <p className="text-xs italic text-zinc-500">These shared sessions no longer exist.</p>
      )}

      <Modal
        open={reviewOpen}
        onClose={() => { if (loading === null) setReviewOpen(false); }}
        title={`Sessions from @${d.senderUsername}`}
      >
        {reviewError && <p className="text-sm text-red-400">{reviewError}</p>}
        {!reviewError && !reviewRows && <p className="text-sm text-zinc-500">Loading…</p>}
        {reviewRows && reviewRows.length > 0 && (
          <div className="space-y-4">
            <p className="text-xs text-zinc-500">
              Untick any session you do not want. Unticked sessions are declined.
            </p>
            {backfillShareNeedsReview(reviewRows) && (
              <p className="text-xs text-amber-400">
                Sessions marked as a likely duplicate start unticked: you already recorded a
                session with @{d.senderUsername} on that date. Tick one to accept it anyway.
              </p>
            )}
            <ul className="max-h-[50dvh] divide-y divide-zinc-800 overflow-y-auto overscroll-contain">
              {reviewRows.map((row) => (
                <li key={row.inviteId}>
                  <label
                    className={clsx(
                      "flex items-center gap-3 py-2",
                      row.alreadyShared || row.noLongerAvailable ? "opacity-50" : "cursor-pointer",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-emerald-500"
                      checked={ticked.has(row.inviteId)}
                      disabled={row.alreadyShared || row.noLongerAvailable || loading !== null}
                      onChange={() => toggle(row.inviteId)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-zinc-200">{formatDate(row.date)}</span>
                      <span className="block truncate text-xs text-zinc-500">
                        {row.alreadyShared
                          ? "Already in your sessions"
                          : row.noLongerAvailable
                            ? "No longer available"
                            : row.location
                            ? `@ ${row.location}`
                            : "No location"}
                      </span>
                      {row.likelyDuplicate && !row.alreadyShared && !row.noLongerAvailable && (
                        <span className="block text-xs text-amber-400">
                          Likely duplicate: you recorded a session with @{d.senderUsername} on this date
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {row.buyIn != null && <span className="text-xs text-zinc-500">{formatCurrency(row.buyIn)}</span>}
                      {row.profit != null && <Badge value={row.profit} />}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" loading={loading === "decline"} disabled={loading !== null} onClick={() => answer([])}>Decline all</Button>
              <Button
                size="sm"
                loading={loading === "accept"}
                disabled={loading !== null || ticked.size === 0}
                onClick={() => answer([...ticked])}
              >
                Accept {ticked.size} of {reviewRows.length}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </li>
  );
}
