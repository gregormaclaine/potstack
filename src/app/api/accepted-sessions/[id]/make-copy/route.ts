import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { resolveSessionPlayers } from "@/lib/resolveSessionPlayers";
import { captureEvent } from "@/lib/posthog";
import { computeAndSaveBreakdownStats } from "@/lib/computeBreakdownStats";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userSession = await auth();
  if (!userSession?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(userSession.user.id);
  const { id } = await params;

  const accepted = await prisma.acceptedSession.findUnique({
    where: { id: Number(id) },
    include: {
      session: {
        include: {
          players: true,
        },
      },
    },
  });

  if (!accepted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (accepted.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const src = accepted.session;

  // Get invitee's own SessionPlayer row (their buy-in/profit in the original session)
  const mySessionPlayer = src.players.find((sp) => sp.id === accepted.sessionPlayerId);
  const myBuyIn   = mySessionPlayer?.buyIn   ?? src.buyIn;
  const myCashOut = mySessionPlayer?.cashOut ?? src.cashOut;
  const myProfit  = mySessionPlayer?.profit  ?? src.profit;

  const { recorderPlayerId, resolved } = await resolveSessionPlayers(accepted.linkId, accepted.sessionPlayerId, accepted.sessionId, userId);

  // The copy's entries by Player, since a Session holds each Player once. One Player can stand
  // for two accounts here, so the recorder comes first, then the earliest entry.
  const copiedPlayers = new Map<number, { playerId: number; buyIn: number | null; cashOut: number | null; profit: number | null }>();

  // No Player stands for the recorder once the Player Link has been deleted.
  if (recorderPlayerId !== null) {
    copiedPlayers.set(recorderPlayerId, { playerId: recorderPlayerId, buyIn: src.buyIn, cashOut: src.cashOut, profit: src.profit });
  }

  // Unresolved players are skipped.
  const originalPlayerMap = new Map(src.players.map((sp) => [sp.playerId, sp]));
  for (const { fromPlayerId, toPlayerId } of resolved) {
    if (copiedPlayers.has(toPlayerId)) continue;
    const orig = originalPlayerMap.get(fromPlayerId);
    copiedPlayers.set(toPlayerId, { playerId: toPlayerId, buyIn: orig?.buyIn ?? null, cashOut: orig?.cashOut ?? null, profit: orig?.profit ?? null });
  }

  const newSession = await prisma.$transaction(async (tx) => {
    const created = await tx.session.create({
      data: {
        date: src.date,
        location: accepted.localLocation ?? src.location,
        notes: src.notes,
        buyIn: myBuyIn,
        cashOut: myCashOut,
        profit: myProfit,
        userId,
        players: { create: [...copiedPlayers.values()] },
      },
    });
    await tx.acceptedSession.delete({ where: { id: Number(id) } });
    return created;
  });

  await computeAndSaveBreakdownStats(userId);

  captureEvent(userSession.user.name ?? `userId[${userId}]`, "accepted session converted to copy", {
    accepted_session_id: Number(id),
    new_session_id: newSession.id,
  });

  return NextResponse.json({ newSessionId: newSession.id });
}
