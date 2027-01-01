import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { loadMatchState } from "@/lib/loadMatchState";
import { isId, matchFailureResponse, parseMatchTarget } from "@/lib/matchRequest";
import { saveMatches } from "@/lib/saveMatches";
import type { MatchChange } from "@/lib/matching";

function parseChange(row: unknown): MatchChange | null {
  if (typeof row !== "object" || row === null || !("fromPlayerId" in row) || !("target" in row)) return null;
  const target = parseMatchTarget(row.target);
  return isId(row.fromPlayerId) && target !== undefined ? { fromPlayerId: row.fromPlayerId, target } : null;
}

function parseChanges(body: unknown): MatchChange[] | null {
  if (typeof body !== "object" || body === null || !("changes" in body) || !Array.isArray(body.changes)) return null;
  const rows: unknown[] = body.changes;
  const changes = rows.map(parseChange);
  return changes.every((change) => change !== null) ? changes : null;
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

  if (!result.ok) return matchFailureResponse(result);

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

  if (!result.ok) return matchFailureResponse(result);

  const { counts, matches } = result;

  captureEvent(session.user.name ?? `userId[${userId}]`, "matches saved", {
    link_id: linkId,
    ...counts,
    started_from: "match_page",
  });

  return NextResponse.json({ counts, matches });
}
