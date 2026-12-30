import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { computeAndSaveBreakdownStats } from "@/lib/computeBreakdownStats";
import {
  serializeSession,
  playerInclude,
  generateSessionInvites,
  refreshSessionInviteNotifications,
} from "@/lib/sessionUtils";
import { planSessionEdit } from "@/lib/sessionEdit";
import type { CreateSessionBody } from "@/types";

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
  const session = await prisma.session.findUnique({
    where: { id: Number(id), userId },
    include: playerInclude,
  });

  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json({ session: serializeSession(session) });
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userSession = await auth();
  if (!userSession?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(userSession.user.id);

  const { id } = await params;
  const sessionId = Number(id);
  const body: CreateSessionBody = await request.json();

  if (!body.date) {
    return NextResponse.json({ error: "Date is required" }, { status: 400 });
  }
  if (body.buyIn == null || body.cashOut == null) {
    return NextResponse.json(
      { error: "Buy-in and cash-out are required" },
      { status: 400 }
    );
  }

  // Verify session belongs to this user
  const existing = await prisma.session.findUnique({
    where: { id: sessionId, userId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Change the Player entries in place: an entry that survives the edit keeps its Session
  // Invite and the recipient's Shared Session, which a delete-and-recreate would destroy.
  const { session, plan, recipientUserIds } = await prisma.$transaction(async (tx) => {
    const [entries, sharedSessions] = await Promise.all([
      tx.sessionPlayer.findMany({
        where: { sessionId },
        select: {
          id: true,
          playerId: true,
          buyIn: true,
          cashOut: true,
          profit: true,
          invite: { select: { status: true } },
          acceptedSession: { select: { id: true } },
        },
      }),
      tx.acceptedSession.findMany({ where: { sessionId }, select: { userId: true } }),
    ]);
    const plan = planSessionEdit({
      entries: entries.map(({ invite, acceptedSession, ...entry }) => ({
        ...entry,
        hasPendingInvite: invite?.status === "PENDING",
        hasSharedSession: acceptedSession !== null,
      })),
      players: body.players ?? [],
      share: !body.skipInvites,
    });

    if (plan.withdrawInviteEntryIds.length) {
      // The edit took these Players' results away, and nobody receives a Session with no
      // result of their own: their pending Session Invite goes, with the Notification
      // offering it. One inside a Backfill Share has no Notification of its own.
      const withdrawn = { sessionPlayerId: { in: plan.withdrawInviteEntryIds }, status: "PENDING" };
      await tx.notification.deleteMany({
        where: { type: "session_invite_received", invite: withdrawn },
      });
      await tx.sessionInvite.deleteMany({ where: withdrawn });
    }

    if (plan.removeEntryIds.length) {
      // Removing an entry cascades to its Session Invite and Shared Session. The invite's
      // Notification would only be detached (SetNull) and left unanswerable, so delete it.
      await tx.notification.deleteMany({
        where: {
          type: "session_invite_received",
          invite: { sessionPlayerId: { in: plan.removeEntryIds } },
        },
      });
      await tx.sessionPlayer.deleteMany({ where: { id: { in: plan.removeEntryIds } } });
    }
    for (const { id: entryId, ...result } of plan.update) {
      await tx.sessionPlayer.update({ where: { id: entryId }, data: result });
    }

    const session = await tx.session.update({
      where: { id: sessionId },
      data: {
        date: new Date(body.date),
        location: body.location ?? null,
        notes: body.notes ?? null,
        buyIn: body.buyIn,
        cashOut: body.cashOut,
        profit: body.cashOut - body.buyIn,
        players: plan.add.length ? { create: plan.add } : undefined,
      },
      include: playerInclude,
    });

    return { session, plan, recipientUserIds: sharedSessions.map((shared) => shared.userId) };
  });

  // A pending Session Invite survives the edit, so its Notification has to show the edited figures.
  await refreshSessionInviteNotifications(sessionId);

  // Share with the Players new to the Session only: everyone else keeps the Session Invite they have.
  if (plan.sharePlayerIds.length) {
    await generateSessionInvites(sessionId, userId, plan.sharePlayerIds, session.players, body.pendingLinkPlayerIds ?? []);
  }

  captureEvent(userSession.user.name ?? `userId[${userId}]`, "session updated", {
    session_id: sessionId,
    buy_in: body.buyIn,
    cash_out: body.cashOut,
    profit: body.cashOut - body.buyIn,
    player_count: body.players?.length ?? 0,
    has_location: !!body.location,
    has_notes: !!body.notes,
  });

  // The edit also changed, or removed, the Shared Session of everyone who had accepted this Session.
  await Promise.all([userId, ...recipientUserIds].map((id) => computeAndSaveBreakdownStats(id)));

  return NextResponse.json({ session: serializeSession(session) });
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

  const existing = await prisma.session.findUnique({
    where: { id: Number(id), userId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  await prisma.session.delete({ where: { id: Number(id) } });

  captureEvent(userSession.user.name ?? `userId[${userId}]`, "session deleted", {
    session_id: Number(id),
  });

  await computeAndSaveBreakdownStats(userId);

  return NextResponse.json({ success: true });
}
