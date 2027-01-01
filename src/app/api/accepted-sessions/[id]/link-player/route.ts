import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { matchRefusalMessage } from "@/lib/matchRefusalMessage";
import { saveMatches } from "@/lib/saveMatches";
import type { MatchChange } from "@/lib/matching";

interface LinkPlayerBody {
  fromPlayerId: number;
  /** Null removes the Match. */
  toPlayerId?: number | null;
  newPlayerName?: string;
}

/** The change a request asks for, or undefined when it names none. */
function requestedTarget({ toPlayerId, newPlayerName }: LinkPlayerBody): MatchChange["target"] | undefined {
  if (toPlayerId) return { playerId: toPlayerId };
  if (newPlayerName?.trim()) return { newName: newPlayerName };
  return toPlayerId === null ? null : undefined;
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

  const body: LinkPlayerBody = await request.json();

  if (!body.fromPlayerId) {
    return NextResponse.json({ error: "fromPlayerId is required" }, { status: 400 });
  }
  const target = requestedTarget(body);
  if (target === undefined) {
    return NextResponse.json(
      { error: "toPlayerId (null to remove the match) or newPlayerName is required" },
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
    where: { sessionId_playerId: { sessionId: accepted.sessionId, playerId: body.fromPlayerId } },
    select: { id: true },
  });
  // The invitee's own row is already settled by the Player Link, so it can't be Matched either.
  if (!fromSessionPlayer || fromSessionPlayer.id === accepted.sessionPlayerId) {
    return NextResponse.json({ error: "Player is not in this session" }, { status: 400 });
  }

  const result = await saveMatches({ linkId, userId, changes: [{ fromPlayerId: body.fromPlayerId, target }] });

  if (!result.ok) {
    switch (result.reason) {
      // The Player Link was deleted after the Shared Session was read.
      case "link_not_found":
      case "link_not_accepted":
        return NextResponse.json({ error: LINK_GONE_ERROR }, { status: 409 });
      case "not_a_party":
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      case "refused": {
        const [refusal] = result.refusals;
        return NextResponse.json(
          { error: matchRefusalMessage(refusal) },
          { status: refusal.reason === "unknown_target" ? 404 : 422 }
        );
      }
      case "conflict":
        return NextResponse.json(
          { error: "Your players changed while you were saving. Try again." },
          { status: 409 }
        );
    }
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
