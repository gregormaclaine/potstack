import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { recordBackfillShareAnswer } from "@/lib/recordBackfillShareAnswer";
import { loadBackfillShareReview } from "@/lib/loadBackfillShareReview";
import type { BackfillShareSelection } from "@/lib/backfillShare";

/** The `accept` of an answer: "all", or the ids of the Session Invites to accept. */
function parseSelection(body: unknown): BackfillShareSelection | null {
  if (typeof body !== "object" || body === null || !("accept" in body)) return null;
  const { accept } = body;
  if (accept === "all") return "all";
  if (Array.isArray(accept) && accept.every((id): id is number => Number.isInteger(id))) return accept;
  return null;
}

/**
 * The review list of a pending Backfill Share, readable only by its recipient: each
 * Session still in it with its date, location, the recipient's own result, whether it
 * is flagged as a likely duplicate and whether its row starts ticked.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(session.user.id);

  const { id } = await params;
  const result = await loadBackfillShareReview(Number(id), userId);

  if (!result.ok) {
    switch (result.reason) {
      case "not_found":
        return NextResponse.json({ error: "Backfill Share not found" }, { status: 404 });
      case "not_recipient":
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      case "already_answered":
        return NextResponse.json({ error: "This Backfill Share has already been answered" }, { status: 409 });
    }
  }

  return NextResponse.json({ sessions: result.rows });
}

/**
 * Answers a Backfill Share as its recipient. The body names the Session Invites to
 * accept (`{ accept: "all" }` or `{ accept: [inviteId, ...] }`); every other Session
 * Invite in it is declined, so `{ accept: [] }` declines all.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(session.user.id);

  const { id } = await params;
  const backfillShareId = Number(id);

  const body: unknown = await request.json().catch(() => null);
  const selection = parseSelection(body);
  if (!selection) {
    return NextResponse.json(
      { error: 'accept must be "all" or a list of Session Invite ids' },
      { status: 400 },
    );
  }

  const result = await recordBackfillShareAnswer({ backfillShareId, userId, selection });

  if (!result.ok) {
    switch (result.reason) {
      case "not_found":
        return NextResponse.json({ error: "Backfill Share not found" }, { status: 404 });
      case "not_recipient":
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      case "already_answered":
        return NextResponse.json({ error: "This Backfill Share has already been answered" }, { status: 409 });
      case "conflict":
        return NextResponse.json(
          { error: "These sessions changed while you were answering. Try again." },
          { status: 409 },
        );
    }
  }

  const { acceptedCount, declinedCount, totalCount } = result;

  captureEvent(session.user.name ?? `userId[${userId}]`, "backfill share answered", {
    backfill_share_id: backfillShareId,
    accepted_count: acceptedCount,
    declined_count: declinedCount,
  });

  return NextResponse.json({ acceptedCount, declinedCount, totalCount });
}
