import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { buildPlayingGraph, DEFAULT_MIN_SHARED_SESSIONS } from "@/lib/playing-graph";

/** Admin-only, read-only wrapper around the Playing Graph module. */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const requestedMin = Number(request.nextUrl.searchParams.get("minSharedSessions"));
  const minSharedSessions =
    Number.isInteger(requestedMin) && requestedMin >= 1 ? requestedMin : DEFAULT_MIN_SHARED_SESSIONS;

  const [users, players, playerLinks, playerEquivalences, sessions] = await Promise.all([
    prisma.user.findMany({ select: { id: true, username: true } }),
    prisma.player.findMany({ select: { id: true, name: true, userId: true } }),
    prisma.playerLink.findMany({
      where: { status: "ACCEPTED" },
      select: {
        status: true,
        ownerUserId: true,
        ownerPlayerId: true,
        linkedUserId: true,
        linkedPlayerId: true,
      },
    }),
    prisma.playerEquivalence.findMany({ select: { fromPlayerId: true, toPlayerId: true } }),
    prisma.session.findMany({
      select: { id: true, userId: true, date: true, players: { select: { playerId: true } } },
    }),
  ]);

  return NextResponse.json(
    buildPlayingGraph(
      {
        users,
        players,
        playerLinks,
        playerEquivalences,
        sessions: sessions.map((s) => ({
          id: s.id,
          userId: s.userId,
          date: s.date,
          playerIds: s.players.map((p) => p.playerId),
        })),
      },
      { minSharedSessions },
    ),
  );
}
