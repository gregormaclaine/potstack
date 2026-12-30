import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import {
  buildPlayingGraph,
  DEFAULT_MIN_SHARED_SESSIONS,
  DEFAULT_PLAYING_GRAPH_WINDOW,
  parsePlayingGraphWindow,
} from "@/lib/playing-graph";
import type { PlayerLinkStatus, PlayingGraphWindow } from "@/lib/playing-graph";

const ACCEPTED: PlayerLinkStatus = "ACCEPTED";

/**
 * The start of the window, at midnight UTC so a Session dated on the boundary day counts.
 * The module takes the date and never reads the clock itself.
 */
function earliestDateFor(window: PlayingGraphWindow, now: Date): Date | undefined {
  if (window === "all") return undefined;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (window === "12m") start.setUTCMonth(start.getUTCMonth() - 12);
  else start.setUTCDate(start.getUTCDate() - 90);
  return start;
}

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

  const window =
    parsePlayingGraphWindow(request.nextUrl.searchParams.get("window")) ?? DEFAULT_PLAYING_GRAPH_WINDOW;
  const earliestDate = earliestDateFor(window, new Date());

  const [users, players, playerLinks, playerEquivalences, sessions] = await Promise.all([
    prisma.user.findMany({ select: { id: true, username: true } }),
    prisma.player.findMany({ select: { id: true, name: true, userId: true } }),
    prisma.playerLink.findMany({
      where: { status: ACCEPTED },
      select: {
        ownerUserId: true,
        ownerPlayerId: true,
        linkedUserId: true,
        linkedPlayerId: true,
      },
    }),
    prisma.playerEquivalence.findMany({ select: { fromPlayerId: true, toPlayerId: true } }),
    prisma.session.findMany({
      where: earliestDate ? { date: { gte: earliestDate } } : undefined,
      select: { id: true, userId: true, date: true, players: { select: { playerId: true } } },
    }),
  ]);

  return NextResponse.json(
    buildPlayingGraph(
      {
        users,
        players,
        // Only accepted links are loaded, and the status column is a plain string.
        playerLinks: playerLinks.map((link) => ({ ...link, status: ACCEPTED })),
        playerEquivalences,
        sessions: sessions.map((s) => ({
          id: s.id,
          userId: s.userId,
          date: s.date,
          playerIds: s.players.map((p) => p.playerId),
        })),
      },
      { minSharedSessions, earliestDate },
    ),
  );
}
