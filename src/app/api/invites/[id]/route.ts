import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import {
  createNotification,
  deleteSessionInviteReceivedNotification,
} from "@/lib/createNotification";
import { captureEvent } from "@/lib/posthog";
import { isConstraintConflict } from "@/lib/constraintConflict";
import { sharedSessionBlock } from "@/lib/sharedSessionBlock";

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

  const invite = await prisma.sessionInvite.findUnique({
    where: { id: Number(id) },
    select: {
      inviteeId: true,
      sessionPlayerId: true,
      session: {
        select: {
          date: true,
          location: true,
          notes: true,
          buyIn: true,
          cashOut: true,
          profit: true,
          user: { select: { username: true } },
          players: {
            select: {
              id: true,
              buyIn: true,
              cashOut: true,
              profit: true,
              player: { select: { name: true } },
            },
            orderBy: { player: { name: "asc" } },
          },
        },
      },
    },
  });

  if (!invite) {
    return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  }
  if (invite.inviteeId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { session: src } = invite;

  return NextResponse.json({
    date: src.date.toISOString(),
    location: src.location,
    notes: src.notes,
    inviterUsername: src.user.username,
    inviterBuyIn: src.buyIn,
    inviterCashOut: src.cashOut,
    inviterProfit: src.profit,
    players: src.players.map((sp) => ({
      name: sp.player.name,
      buyIn: sp.buyIn,
      cashOut: sp.cashOut,
      profit: sp.profit,
      isYou: sp.id === invite.sessionPlayerId,
    })),
  });
}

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
  const body: { action: "accept" | "reject" } = await request.json();

  const invite = await prisma.sessionInvite.findUnique({
    where: { id: Number(id) },
    include: {
      session: { select: { date: true, location: true, userId: true, user: { select: { username: true } } } },
      invitee: { select: { username: true } },
      backfillShare: { select: { status: true } },
    },
  });

  if (!invite) {
    return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  }
  if (invite.inviteeId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (invite.status !== "PENDING") {
    return NextResponse.json({ error: "Invite is not pending" }, { status: 400 });
  }
  // A Session Invite in a Backfill Share is answered with the rest of it, never alone.
  if (invite.backfillShare?.status === "PENDING") {
    return NextResponse.json(
      { error: "This invite is part of a Backfill Share and is answered through it" },
      { status: 409 },
    );
  }

  const sessionDate          = invite.session.date.toISOString();
  const sessionLocation      = invite.session.location;
  const sessionOwnerUsername = invite.session.user.username;
  const inviteeUsername      = invite.invitee.username;

  if (body.action === "reject") {
    await prisma.sessionInvite.update({
      where: { id: Number(id) },
      data: { status: "REJECTED" },
    });

    await Promise.all([
      deleteSessionInviteReceivedNotification(invite.id, userId),
      createNotification({
        userId,
        causedByUserId: userId,
        sessionId: invite.sessionId,
        data: { type: "session_invite_rejected_by_me", otherUsername: sessionOwnerUsername, sessionDate, sessionLocation },
      }),
      createNotification({
        userId: invite.session.userId,
        causedByUserId: userId,
        sessionId: invite.sessionId,
        data: { type: "session_invite_rejected", otherUsername: inviteeUsername, sessionDate, sessionLocation },
      }),
    ]);

    captureEvent(session.user.name ?? `userId[${userId}]`, "session invite rejected", {
      invite_id: Number(id),
    });

    return NextResponse.json({ success: true });
  }

  // A Shared Session outlives its Player Link, so the invitee can already have this Session,
  // or the entry can already be someone's Shared Session, from before a link was deleted.
  const alreadyShared = await prisma.acceptedSession.findMany({
    where: {
      OR: [{ userId, sessionId: invite.sessionId }, { sessionPlayerId: invite.sessionPlayerId }],
    },
    select: { userId: true },
  });
  const block = sharedSessionBlock(alreadyShared, userId);
  if (block === "already_yours") {
    return NextResponse.json({ error: "This session is already in your sessions" }, { status: 409 });
  }
  if (block === "no_longer_available") {
    // The entry is another user's Shared Session, so this Session Invite can never be accepted.
    // It is declined so that it stops asking for an answer. The sender is not Notified: the
    // invitee declined nothing.
    const resolved = await prisma.sessionInvite.updateMany({
      where: { id: invite.id, status: "PENDING" },
      data: { status: "REJECTED" },
    });
    if (resolved.count > 0) {
      await Promise.all([
        deleteSessionInviteReceivedNotification(invite.id, userId),
        createNotification({
          userId,
          causedByUserId: userId,
          sessionId: invite.sessionId,
          data: {
            type: "session_invite_rejected_by_me",
            otherUsername: sessionOwnerUsername,
            sessionDate,
            sessionLocation,
            noLongerAvailable: true,
          },
        }),
      ]);

      captureEvent(session.user.name ?? `userId[${userId}]`, "session invite no longer available", {
        invite_id: invite.id,
      });
    }

    return NextResponse.json(
      { error: "This session is no longer available", noLongerAvailable: true },
      { status: 409 },
    );
  }

  // ── Accept: create an AcceptedSession reference (no data duplication) ────────
  const accepted = await prisma
    .$transaction(async (tx) => {
      const record = await tx.acceptedSession.create({
        data: { userId, sessionId: invite.sessionId, inviteId: Number(id), sessionPlayerId: invite.sessionPlayerId, linkId: invite.linkId },
      });
      await tx.sessionInvite.update({
        where: { id: Number(id) },
        data: { status: "ACCEPTED" },
      });
      return record;
    })
    .catch((error: unknown) => {
      // Lost a race: the Session was accepted or deleted between the checks above and here.
      if (isConstraintConflict(error)) return null;
      throw error;
    });
  if (!accepted) {
    return NextResponse.json(
      { error: "This session changed while you were accepting it. Refresh and try again." },
      { status: 409 },
    );
  }

  await Promise.all([
    deleteSessionInviteReceivedNotification(invite.id, userId),
    createNotification({
      userId,
      causedByUserId: userId,
      sessionId: invite.sessionId,
      data: { type: "session_invite_accepted_by_me", otherUsername: sessionOwnerUsername, sessionDate, sessionLocation, acceptedSessionId: accepted.id },
    }),
    createNotification({
      userId: invite.session.userId,
      causedByUserId: userId,
      sessionId: invite.sessionId,
      data: { type: "session_invite_accepted", otherUsername: inviteeUsername, sessionDate, sessionLocation },
    }),
  ]);

  captureEvent(session.user.name ?? `userId[${userId}]`, "session invite accepted", {
    invite_id: Number(id),
    accepted_session_id: accepted.id,
  });

  return NextResponse.json({ acceptedSessionId: accepted.id });
}
