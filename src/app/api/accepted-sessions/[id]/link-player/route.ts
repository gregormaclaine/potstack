import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { matchRefusalMessage } from "@/lib/matchRefusalMessage";
import { isId, matchFailureResponse, parseMatchTarget } from "@/lib/matchRequest";
import { saveMatches } from "@/lib/saveMatches";
import type { MatchChange } from "@/lib/matching";

/** The change a request asks for. Reads `{ fromPlayerId, toPlayerId }` or `{ fromPlayerId, newPlayerName }`, or null if it is neither. */
function parseBody(body: unknown): MatchChange | null {
  if (typeof body !== "object" || body === null || !("fromPlayerId" in body) || !isId(body.fromPlayerId)) return null;
  const { fromPlayerId } = body;
  const toPlayerId = "toPlayerId" in body ? body.toPlayerId : undefined;
  const newPlayerName = "newPlayerName" in body ? body.newPlayerName : undefined;
  if (toPlayerId !== undefined && newPlayerName !== undefined) return null;

  const target = parseMatchTarget(
    newPlayerName !== undefined ? { newName: newPlayerName } : toPlayerId === null ? null : { playerId: toPlayerId },
  );
  return target === undefined ? null : { fromPlayerId, target };
}

const LINK_GONE_ERROR =
  "You are no longer linked with the user who shared this session, so its players can't be matched.";

/**
 * Matches one Player from a Shared Session, or changes or removes the Match. It is saved on the
 * Player Link, so it applies to every Shared Session that came through it.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userSession = await auth();
  if (!userSession?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(userSession.user.id);
  const { id } = await params;

  const change = parseBody(await request.json().catch(() => null));
  if (!change) {
    return NextResponse.json(
      { error: "fromPlayerId and one of toPlayerId (null to remove the match) or newPlayerName are required" },
      { status: 400 }
    );
  }

  const accepted = await prisma.acceptedSession.findUnique({
    where: { id: Number(id) },
    select: { userId: true, linkId: true, sessionId: true, sessionPlayerId: true },
  });

  if (!accepted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (accepted.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // A Player Equivalence belongs to a Player Link, so there is nowhere to record one
  // once the link this Shared Session came through has been deleted.
  const linkId = accepted.linkId;
  if (linkId === null) {
    return NextResponse.json({ error: LINK_GONE_ERROR }, { status: 409 });
  }

  const fromSessionPlayer = await prisma.sessionPlayer.findUnique({
    where: { sessionId_playerId: { sessionId: accepted.sessionId, playerId: change.fromPlayerId } },
    select: { id: true },
  });
  // The invitee's own row is already settled by the Player Link, so it can't be Matched either.
  if (!fromSessionPlayer || fromSessionPlayer.id === accepted.sessionPlayerId) {
    return NextResponse.json({ error: "Player is not in this session" }, { status: 400 });
  }

  const result = await saveMatches({ linkId, userId, changes: [change] });

  if (!result.ok) {
    // The Player Link was deleted after the Shared Session was read.
    if (result.reason === "link_not_found" || result.reason === "link_not_accepted") {
      return NextResponse.json({ error: LINK_GONE_ERROR }, { status: 409 });
    }
    if (result.reason === "refused") {
      return NextResponse.json({ error: matchRefusalMessage(result.refusals[0]) }, { status: 422 });
    }
    return matchFailureResponse(result);
  }

  captureEvent(userSession.user.name ?? `userId[${userId}]`, "matches saved", {
    link_id: linkId,
    ...result.counts,
    started_from: "shared_session",
    accepted_session_id: Number(id),
  });

  const player = result.matches[0]?.player ?? null;
  return NextResponse.json({ toPlayerId: player?.id ?? null, toPlayerName: player?.name ?? null });
}
