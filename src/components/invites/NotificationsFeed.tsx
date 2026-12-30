"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import Tooltip from "@/components/ui/Tooltip";
import PlayerCombobox, { type ComboboxPlayer } from "@/components/ui/PlayerCombobox";
import { formatDate } from "@/lib/formatters";
import { useFormatCurrency } from "@/contexts/SettingsContext";
import { useServerState } from "@/hooks/useServerState";
import { loadUnreadCount } from "@/lib/unreadCount";
import {
  backfillShareIsGone,
  backfillShareNeedsReview,
  describeAcceptedOfBackfillShare,
  type BackfillShareReviewRow,
  type BackfillShareReviewSession,
  type BackfillShareSelection,
} from "@/lib/backfillShare";
import type {
  NotificationRow,
  NotificationData,
  LinkRequestReceivedData,
  SessionInviteReceivedData,
  BackfillShareReceivedData,
} from "@/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={clsx(
      "rounded-full px-2 py-0.5 text-xs font-medium",
      status === "ACCEPTED" && "bg-emerald-600/20 text-emerald-400",
      status === "PENDING"  && "bg-yellow-600/20 text-yellow-400",
      status === "REJECTED" && "bg-red-600/20 text-red-400",
    )}>
      {status === "ACCEPTED" ? "Accepted" : status === "PENDING" ? "Pending" : "Rejected"}
    </span>
  );
}

function SessionLink({ sessionId, date, acceptedSessionId }: { sessionId: number | null; date: string; acceptedSessionId?: number }) {
  const label = formatDate(date);
  if (acceptedSessionId != null) {
    return (
      <Link href={`/accepted-sessions/${acceptedSessionId}`} className="text-zinc-200 underline underline-offset-2 hover:text-white">
        {label}
      </Link>
    );
  }
  if (sessionId !== null) {
    return (
      <Link href={`/sessions/${sessionId}`} className="text-zinc-200 underline underline-offset-2 hover:text-white">
        {label}
      </Link>
    );
  }
  return (
    <Tooltip content="Session no longer exists" className="cursor-default text-zinc-500 line-through">
      {label}
    </Tooltip>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface MyPlayer {
  id: number;
  name: string;
  /** How many Sessions a Backfill Share for this Player would hold right now. */
  backfillEligibleCount: number;
}

interface NotificationsFeedProps {
  notifications: NotificationRow[];
  myPlayers: MyPlayer[];
  isAdmin?: boolean;
}

function AdminIdBadge({ id }: { id: number }) {
  return (
    <Tooltip
      label="Notification ID"
      content={`ID: ${id}`}
      className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-zinc-800 text-[10px] text-zinc-500 hover:text-zinc-300 cursor-help"
    >
      #
    </Tooltip>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function NotificationsFeed({ notifications, myPlayers, isAdmin = false }: NotificationsFeedProps) {
  const [notifList, setNotifList] = useServerState(notifications);

  // Rendering the feed marked everything read, so the count is only right once a
  // render has arrived. This covers both opening the feed and refreshing it.
  useEffect(() => {
    void loadUnreadCount();
  }, [notifications]);

  function replaceNotif(id: number, replacement: NotificationRow) {
    setNotifList((prev) => prev.map((n) => (n.id === id ? replacement : n)));
  }

  if (notifList.length === 0) {
    return <div className="py-16 text-center text-zinc-500">No notifications yet.</div>;
  }

  return (
    <ul className="space-y-3">
      {notifList.map((notif) => {
        const { id, type, data, sessionId } = notif;

        if (type === "link_request_received") {
          const d = data as LinkRequestReceivedData & { type: "link_request_received" };
          const linkPending = notif.link?.status === "PENDING";
          return (
            <LinkRequestReceivedCard
              key={id}
              notif={notif}
              d={d}
              linkPending={linkPending}
              linkId={notif.linkId ?? 0}
              myPlayers={myPlayers}
              onReplace={(n) => replaceNotif(id, n)}
              isAdmin={isAdmin}
            />
          );
        }

        if (type === "session_invite_received") {
          const d = data as SessionInviteReceivedData & { type: "session_invite_received" };
          const invitePending = notif.invite?.status === "PENDING";
          return (
            <SessionInviteReceivedCard
              key={id}
              notif={notif}
              d={d}
              invitePending={invitePending}
              onReplace={(n) => replaceNotif(id, n)}
              isAdmin={isAdmin}
            />
          );
        }

        if (data.type === "backfill_share_received") {
          return (
            <BackfillShareReceivedCard
              key={id}
              notif={notif}
              d={data}
              onReplace={(n) => replaceNotif(id, n)}
              isAdmin={isAdmin}
            />
          );
        }

        return (
          <li key={id} className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm text-zinc-300">
                  <NotificationText data={data} sessionId={sessionId} />
                </p>
                <p className="text-xs text-zinc-600 flex items-center gap-1.5">
                  {timeAgo(notif.createdAt)}
                  {isAdmin && <AdminIdBadge id={notif.id} />}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ── NotificationText ──────────────────────────────────────────────────────────

function NotificationText({ data, sessionId }: { data: NotificationData; sessionId: number | null }) {
  switch (data.type) {
    case "link_accepted":
      return <>You linked <span className="font-medium text-zinc-100">@{data.otherUsername}</span> to your player <span className="font-medium text-zinc-100">&ldquo;{data.myPlayerName}&rdquo;</span></>;

    case "link_rejected_sent":
      return <><span className="font-medium text-zinc-100">@{data.otherUsername}</span> rejected your link request for <span className="font-medium text-zinc-100">&ldquo;{data.playerName}&rdquo;</span></>;

    case "link_rejected_received":
      return <>You rejected <span className="font-medium text-zinc-100">@{data.otherUsername}</span>&apos;s link request for <span className="font-medium text-zinc-100">&ldquo;{data.playerName}&rdquo;</span></>;

    case "link_broken":
      return <>Your link with <span className="font-medium text-zinc-100">@{data.otherUsername}</span> has been broken <span className="text-zinc-500">(your &ldquo;{data.myPlayerName}&rdquo; ↔ their &ldquo;{data.theirPlayerName}&rdquo;)</span></>;

    case "session_invite_accepted":
      return <><span className="font-medium text-zinc-100">@{data.otherUsername}</span> accepted your session from <SessionLink sessionId={sessionId} date={data.sessionDate} /></>;

    case "session_invite_accepted_by_me":
      return <>You accepted <span className="font-medium text-zinc-100">@{data.otherUsername}</span>&apos;s session from <SessionLink sessionId={sessionId} date={data.sessionDate} acceptedSessionId={data.acceptedSessionId} /></>;

    case "session_invite_rejected":
      return <><span className="font-medium text-zinc-100">@{data.otherUsername}</span> rejected your session from <SessionLink sessionId={sessionId} date={data.sessionDate} /></>;

    case "session_invite_rejected_by_me":
      return <>You rejected <span className="font-medium text-zinc-100">@{data.otherUsername}</span>&apos;s session from <SessionLink sessionId={null} date={data.sessionDate} /></>;

    case "backfill_share_answered":
      return <><span className="font-medium text-zinc-100">@{data.otherUsername}</span> accepted {describeAcceptedOfBackfillShare(data.acceptedCount, data.totalCount)} you shared</>;

    case "backfill_share_answered_by_me":
      return <>You accepted {describeAcceptedOfBackfillShare(data.acceptedCount, data.totalCount)} <span className="font-medium text-zinc-100">@{data.otherUsername}</span> shared with you</>;

    default:
      return null;
  }
}

// ── LinkRequestReceivedCard ───────────────────────────────────────────────────

function LinkRequestReceivedCard({
  notif,
  d,
  linkPending,
  linkId,
  myPlayers,
  onReplace,
  isAdmin,
}: {
  notif: NotificationRow;
  d: LinkRequestReceivedData;
  linkPending: boolean;
  linkId: number;
  myPlayers: MyPlayer[];
  onReplace: (n: NotificationRow) => void;
  isAdmin: boolean;
}) {
  const [isAccepting, setIsAccepting] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<ComboboxPlayer | null>(null);
  const [pickError, setPickError] = useState("");
  const [loading, setLoading] = useState<"confirm" | "reject" | null>(null);
  const [backfillShare, setBackfillShare] = useState(true);

  // How many of the acceptor's Sessions a Backfill Share for the picked Player would
  // hold. A Player they are creating (id -1) is not among theirs, so it has none.
  const backfillEligibleCount =
    myPlayers.find((p) => p.id === selectedPlayer?.id)?.backfillEligibleCount ?? 0;

  async function confirmAccept() {
    setPickError("");
    if (!selectedPlayer) { setPickError("Please select or create a player."); return; }

    setLoading("confirm");
    try {
      const isCreating = selectedPlayer.id === -1;
      const body: Record<string, unknown> = { action: "accept" };
      if (isCreating) { body.newPlayerName = selectedPlayer.name; }
      else { body.targetPlayerId = selectedPlayer.id; }
      body.backfillShare = backfillEligibleCount > 0 && backfillShare;

      const res = await fetch(`/api/links/${linkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const resData: { error?: string } = await res.json();
      if (!res.ok) { setPickError(resData.error ?? "Failed to accept"); return; }

      onReplace({
        ...notif,
        type: "link_accepted",
        data: { type: "link_accepted", otherUsername: d.requesterUsername, myPlayerName: selectedPlayer.name },
        link: { status: "ACCEPTED" },
      });
    } finally {
      setLoading(null);
    }
  }

  async function reject() {
    setLoading("reject");
    try {
      const res = await fetch(`/api/links/${linkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject" }),
      });
      if (!res.ok) return;
      onReplace({
        ...notif,
        type: "link_rejected_received",
        data: { type: "link_rejected_received", otherUsername: d.requesterUsername, playerName: d.playerName },
        link: { status: "REJECTED" },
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
            <span className="font-medium text-zinc-100">@{d.requesterUsername}</span> wants to link their player{" "}
            <span className="font-medium text-zinc-100">&ldquo;{d.playerName}&rdquo;</span> to your account
          </p>
          <p className="text-xs text-zinc-600 flex items-center gap-1.5">
            {timeAgo(notif.createdAt)}
            {isAdmin && <AdminIdBadge id={notif.id} />}
          </p>
        </div>
        {!linkPending && <StatusPill status={notif.link?.status ?? "PENDING"} />}
      </div>

      {linkPending && !isAccepting && (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" loading={loading === "reject"} onClick={reject}>Reject</Button>
          <Button size="sm" onClick={() => { setIsAccepting(true); setSelectedPlayer(null); setPickError(""); setBackfillShare(true); }}>Accept</Button>
        </div>
      )}

      {linkPending && isAccepting && (
        <div className="space-y-3 border-t border-zinc-800 pt-3">
          <p className="text-sm text-zinc-400">
            Which of your players represents <span className="font-medium text-zinc-200">@{d.requesterUsername}</span>?
          </p>
          <PlayerCombobox
            players={myPlayers}
            value={selectedPlayer}
            onChange={(p) => { setSelectedPlayer(p); setPickError(""); }}
            onConfirm={confirmAccept}
          />
          {backfillEligibleCount > 0 && (
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 transition-colors hover:border-zinc-600">
              <input
                type="checkbox"
                checked={backfillShare}
                onChange={(e) => setBackfillShare(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-emerald-500"
              />
              <span className="text-sm text-zinc-300">
                Also share{" "}
                <span className="font-medium text-zinc-100">
                  {backfillEligibleCount} past {backfillEligibleCount === 1 ? "session" : "sessions"}
                </span>{" "}
                with @{d.requesterUsername}
              </span>
            </label>
          )}
          {pickError && <p className="text-sm text-red-400">{pickError}</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setIsAccepting(false); setPickError(""); }}>Cancel</Button>
            <Button size="sm" loading={loading === "confirm"} onClick={confirmAccept}>Confirm</Button>
          </div>
        </div>
      )}
    </li>
  );
}

// ── BackfillShareReceivedCard ─────────────────────────────────────────────────

/** A row of a Backfill Share's review list as the API sends it, its date an ISO string. */
type BackfillShareReviewRowJson = Omit<BackfillShareReviewRow<BackfillShareReviewSession>, "date"> & {
  date: string;
};

function BackfillShareReceivedCard({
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
      const result: { acceptedCount: number; totalCount: number } = await res.json();

      // Nothing was left in it to answer, so nothing was accepted or declined.
      if (result.totalCount === 0) {
        showAsGone();
        return;
      }
      if (result.acceptedCount > 0) {
        router.push("/sessions");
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
              {d.sessionCount} past {d.sessionCount === 1 ? "session" : "sessions"}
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
                Sessions marked as a possible duplicate start unticked: you already recorded a
                session with @{d.senderUsername} on that date. Tick one to accept it anyway.
              </p>
            )}
            <ul className="max-h-[50dvh] divide-y divide-zinc-800 overflow-y-auto overscroll-contain">
              {reviewRows.map((row) => (
                <li key={row.inviteId}>
                  <label
                    className={clsx(
                      "flex items-center gap-3 py-2",
                      row.alreadyShared ? "opacity-50" : "cursor-pointer",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-emerald-500"
                      checked={ticked.has(row.inviteId)}
                      disabled={row.alreadyShared || loading !== null}
                      onChange={() => toggle(row.inviteId)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-zinc-200">{formatDate(row.date)}</span>
                      <span className="block truncate text-xs text-zinc-500">
                        {row.alreadyShared
                          ? "Already in your sessions"
                          : row.location
                            ? `@ ${row.location}`
                            : "No location"}
                      </span>
                      {row.likelyDuplicate && !row.alreadyShared && (
                        <span className="block text-xs text-amber-400">
                          Possible duplicate: you recorded a session with @{d.senderUsername} on this date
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

// ── InviteSessionDetail types ─────────────────────────────────────────────────

interface InviteSessionDetailPlayer {
  name: string;
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
  isYou: boolean;
}

interface InviteSessionDetail {
  date: string;
  location: string | null;
  notes: string | null;
  inviterUsername: string;
  inviterBuyIn: number;
  inviterCashOut: number;
  inviterProfit: number;
  players: InviteSessionDetailPlayer[];
}

// ── SessionInviteReceivedCard ─────────────────────────────────────────────────

function SessionInviteReceivedCard({
  notif,
  d,
  invitePending,
  onReplace,
  isAdmin,
}: {
  notif: NotificationRow;
  d: SessionInviteReceivedData;
  invitePending: boolean;
  onReplace: (n: NotificationRow) => void;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const { formatCurrency } = useFormatCurrency();
  const [loading, setLoading] = useState<"accept" | "reject" | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewData, setViewData] = useState<InviteSessionDetail | null>(null);
  const [viewLoading, setViewLoading] = useState(false);

  async function openView() {
    setViewOpen(true);
    if (viewData || !notif.inviteId) return;
    setViewLoading(true);
    try {
      const res = await fetch(`/api/invites/${notif.inviteId}`);
      if (res.ok) setViewData(await res.json());
    } finally {
      setViewLoading(false);
    }
  }

  async function accept() {
    if (!notif.inviteId) return;
    setLoading("accept");
    try {
      const res = await fetch(`/api/invites/${notif.inviteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept" }),
      });
      if (!res.ok) return;
      const data: { acceptedSessionId: number } = await res.json();
      router.push(`/accepted-sessions/${data.acceptedSessionId}`);
    } finally {
      setLoading(null);
    }
  }

  async function reject() {
    if (!notif.inviteId) return;
    setLoading("reject");
    try {
      const res = await fetch(`/api/invites/${notif.inviteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject" }),
      });
      if (!res.ok) return;
      onReplace({
        ...notif,
        type: "session_invite_rejected_by_me",
        data: { type: "session_invite_rejected_by_me", otherUsername: d.inviterUsername, sessionDate: d.sessionDate, sessionLocation: d.sessionLocation },
        invite: { status: "REJECTED" },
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
            <span className="font-medium text-zinc-100">@{d.inviterUsername}</span> shared a session with you from{" "}
            <span className="text-zinc-200">{formatDate(d.sessionDate)}</span>
            {d.sessionLocation && <span className="text-zinc-500"> @ {d.sessionLocation}</span>}
          </p>
          <p className="text-xs text-zinc-600 flex items-center gap-1.5">
            {timeAgo(notif.createdAt)}
            {isAdmin && <AdminIdBadge id={notif.id} />}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!invitePending && notif.invite && <StatusPill status={notif.invite.status} />}
          {notif.inviteId && (
            <button
              onClick={openView}
              className="text-xs text-zinc-500 hover:text-zinc-300 underline underline-offset-2 transition-colors"
            >
              View
            </button>
          )}
        </div>
      </div>

      {invitePending && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-sm">
            {d.buyIn != null && <span className="text-zinc-400"><span className="mr-1 text-xs text-zinc-600">Buy-in</span>{formatCurrency(d.buyIn)}</span>}
            {d.cashOut != null && <span className="text-zinc-400"><span className="mr-1 text-xs text-zinc-600">Cash-out</span>{formatCurrency(d.cashOut)}</span>}
            {d.profit != null && <Badge value={d.profit} />}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" loading={loading === "reject"} onClick={reject}>Reject</Button>
            <Button size="sm" loading={loading === "accept"} onClick={accept}>Accept</Button>
          </div>
        </div>
      )}

      {!invitePending && notif.invite && d.profit != null && <Badge value={d.profit} />}

      {!notif.inviteId && (
        <p className="text-xs italic text-zinc-500">The invite no longer exists.</p>
      )}

      <Modal open={viewOpen} onClose={() => setViewOpen(false)} title="Session Details">
        {viewLoading && <p className="text-sm text-zinc-500">Loading…</p>}
        {!viewLoading && viewData && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-zinc-100">{formatDate(viewData.date)}</p>
              {viewData.location && <p className="text-xs text-zinc-400">@ {viewData.location}</p>}
              {viewData.notes && <p className="mt-1 text-xs text-zinc-500">{viewData.notes}</p>}
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-600">Your result</p>
              <div className="flex items-center gap-4 text-sm">
                {d.buyIn != null && <span className="text-zinc-400"><span className="mr-1 text-xs text-zinc-600">Buy-in</span>{formatCurrency(d.buyIn)}</span>}
                {d.cashOut != null && <span className="text-zinc-400"><span className="mr-1 text-xs text-zinc-600">Cash-out</span>{formatCurrency(d.cashOut)}</span>}
                {d.profit != null && <Badge value={d.profit} />}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-600">All players</p>
              <ul className="space-y-1.5">
                <li className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">
                    @{viewData.inviterUsername}
                    <span className="ml-1.5 text-xs text-zinc-600">(host)</span>
                  </span>
                  <div className="flex items-center gap-3">
                    {viewData.inviterBuyIn != null && <span className="text-xs text-zinc-500">{formatCurrency(viewData.inviterBuyIn)}</span>}
                    <Badge value={viewData.inviterProfit} />
                  </div>
                </li>
                {viewData.players.map((p, i) => (
                  <li key={i} className="flex items-center justify-between text-sm">
                    <span className={clsx("text-zinc-300", p.isYou && "font-medium text-zinc-100")}>
                      {p.name}
                      {p.isYou && <span className="ml-1.5 text-xs text-zinc-600">(you)</span>}
                    </span>
                    <div className="flex items-center gap-3">
                      {p.buyIn != null && <span className="text-xs text-zinc-500">{formatCurrency(p.buyIn)}</span>}
                      {p.profit != null && <Badge value={p.profit} />}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </li>
  );
}
