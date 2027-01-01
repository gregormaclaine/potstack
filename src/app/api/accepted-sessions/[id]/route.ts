import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { resolveSessionPlayers, toAcceptedSessionPlayers } from "@/lib/resolveSessionPlayers";
import { captureEvent } from "@/lib/posthog";

export async function GET(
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
          players: {
            include: { player: { select: { id: true, name: true } } },
            orderBy: { player: { name: "asc" } },
          },
          user: { select: { username: true } },
        },
      },
      sessionPlayer: { select: { id: true } },
    },
  });

  if (!accepted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (accepted.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const resolution = await resolveSessionPlayers(accepted.linkId, accepted.sessionPlayerId, accepted.sessionId, userId);
  const players = toAcceptedSessionPlayers(accepted.session.players, accepted.sessionPlayerId, resolution);

  return NextResponse.json({
    id: accepted.id,
    sessionId: accepted.sessionId,
    date: accepted.session.date.toISOString(),
    location: accepted.session.location,
    localLocation: accepted.localLocation,
    notes: accepted.session.notes,
    inviterUsername: accepted.session.user.username,
    players,
  });
}

export async function DELETE(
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
    select: { userId: true, inviteId: true },
  });

  if (!accepted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (accepted.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.acceptedSession.delete({ where: { id: Number(id) } });
    if (accepted.inviteId !== null) {
      await tx.sessionInvite.update({
        where: { id: accepted.inviteId },
        data: { status: "DISMISSED" },
      });
    }
  });

  captureEvent(userSession.user.name ?? `userId[${userId}]`, "accepted session dismissed", {
    accepted_session_id: Number(id),
  });

  return NextResponse.json({ success: true });
}
