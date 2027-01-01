import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { loadMatchState } from "@/lib/loadMatchState";
import { saveMatches, type SaveMatchesResult } from "@/lib/saveMatches";
import type { MatchChange } from "@/lib/matching";

function parseChange(row: unknown): MatchChange | null {
  if (typeof row !== "object" || row === null || !("fromPlayerId" in row) || !("target" in row)) return null;
  const { fromPlayerId, target } = row;
  if (typeof fromPlayerId !== "number" || !Number.isInteger(fromPlayerId)) return null;
  if (target === null) return { fromPlayerId, target };
  if (typeof target !== "object" || ("playerId" in target && "newName" in target)) return null;
  if ("playerId" in target && typeof target.playerId === "number" && Number.isInteger(target.playerId)) {
    return { fromPlayerId, target: { playerId: target.playerId } };
  }
  if ("newName" in target && typeof target.newName === "string") {
    return { fromPlayerId, target: { newName: target.newName } };
  }
  return null;
}

function parseChanges(body: unknown): MatchChange[] | null {
  if (typeof body !== "object" || body === null || !("changes" in body) || !Array.isArray(body.changes)) return null;
  const rows: unknown[] = body.changes;
  const changes = rows.map(parseChange);
  return changes.every((change) => change !== null) ? changes : null;
}

function failureResponse(failure: Extract<SaveMatchesResult, { ok: false }>) {
  switch (failure.reason) {
    case "link_not_found":
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    case "not_a_party":
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    case "link_not_accepted":
      return NextResponse.json({ error: "Link is not accepted" }, { status: 400 });
    case "refused":
      return NextResponse.json(
        { error: "Some matches can't be saved.", refusals: failure.refusals },
        { status: 422 },
      );
    // Other requests kept changing the user's Players while this one was writing.
    case "conflict":
      return NextResponse.json(
        { error: "Your players changed while you were saving. Try again." },
        { status: 409 },
      );
  }
}

/**
 * What the user has to Match through this Player Link, as the plain rows the rules in
 * `@/lib/matching` work on, so that the page can apply them to an unsaved draft.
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
  const result = await loadMatchState(Number(id), userId);

  if (!result.ok) return failureResponse(result);

  return NextResponse.json({ otherUsername: result.otherUsername, state: result.state });
}

/**
 * Saves Matches, all or none. The body is `{ changes: [{ fromPlayerId, target }, ...] }`, only the
 * changed rows, where `target` is `{ playerId }`, `{ newName }`, or null to remove the Match.
 * A refused Save answers 422 with the reason for each refused row in `refusals`.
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
  const linkId = Number(id);

  const body: unknown = await request.json().catch(() => null);
  const changes = parseChanges(body);
  if (!changes) {
    return NextResponse.json(
      { error: "changes must be a list of { fromPlayerId, target }" },
      { status: 400 },
    );
  }

  const result = await saveMatches({ linkId, userId, changes });

  if (!result.ok) return failureResponse(result);

  const { counts, matches } = result;

  captureEvent(session.user.name ?? `userId[${userId}]`, "matches saved", {
    link_id: linkId,
    ...counts,
    started_from: "match_page",
  });

  return NextResponse.json({ counts, matches });
}
