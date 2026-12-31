import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { createNotification } from "@/lib/createNotification";
import { captureEvent } from "@/lib/posthog";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(session.user.id);

  const type = request.nextUrl.searchParams.get("type");

  if (type === "sent") {
    const links = await prisma.playerLink.findMany({
      where: { ownerUserId: userId },
      select: {
        id: true,
        status: true,
        ownerPlayerId: true,
        linkedUser: { select: { username: true, avatar: true } },
      },
    });
    return NextResponse.json({
      links: links.map((l: (typeof links)[number]) => ({
        id: l.id,
        status: l.status,
        playerId: l.ownerPlayerId,
        linkedUsername: l.linkedUser.username,
        linkedUserAvatar: l.linkedUser.avatar,
      })),
    });
  }

  if (type === "accepted-received") {
    const links = await prisma.playerLink.findMany({
      where: { linkedUserId: userId, status: "ACCEPTED", linkedPlayerId: { not: null } },
      select: {
        id: true,
        status: true,
        linkedPlayerId: true,
        ownerUser: { select: { username: true, avatar: true } },
      },
    });
    return NextResponse.json({
      links: links
        .filter((l: (typeof links)[number]) => l.linkedPlayerId !== null)
        .map((l: (typeof links)[number]) => ({
          id: l.id,
          status: l.status,
          playerId: l.linkedPlayerId as number,
          linkedUsername: l.ownerUser.username,
          linkedUserAvatar: l.ownerUser.avatar,
        })),
    });
  }

  if (type === "received") {
    const links = await prisma.playerLink.findMany({
      where: { linkedUserId: userId, status: "PENDING" },
      select: {
        id: true,
        status: true,
        createdAt: true,
        ownerUser: { select: { username: true, avatar: true } },
        ownerPlayer: { select: { name: true } },
      },
    });
    return NextResponse.json({
      links: links.map((l: (typeof links)[number]) => ({
        id: l.id,
        status: l.status,
        createdAt: l.createdAt.toISOString(),
        requesterUsername: l.ownerUser.username,
        requesterAvatar: l.ownerUser.avatar,
        playerName: l.ownerPlayer.name,
      })),
    });
  }

  return NextResponse.json({ error: "type must be 'sent' or 'received'" }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(session.user.id);

  const body: { playerId: number; linkedUsername: string; backfillShare?: boolean } =
    await request.json();
  // The requester's choice to Backfill Share once the link is accepted. Only stored
  // here: nothing is Shared while the link is pending.
  const backfillShareOnAccept = body.backfillShare === true;

  // Verify the player belongs to the current user
  const player = await prisma.player.findUnique({
    where: { id: body.playerId, userId },
    include: { user: { select: { username: true } } },
  });
  if (!player) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  // Find the target user
  const target = await prisma.user.findUnique({
    where: { username: body.linkedUsername },
    select: { id: true },
  });
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Prevent self-linking
  if (target.id === userId) {
    return NextResponse.json({ error: "Cannot link to yourself" }, { status: 400 });
  }

  // Check for an existing link (any status)
  const existing = await prisma.playerLink.findUnique({
    where: { ownerPlayerId_linkedUserId: { ownerPlayerId: body.playerId, linkedUserId: target.id } },
  });
  if (existing) {
    return NextResponse.json({ error: "Link already exists" }, { status: 409 });
  }

  const link = await prisma.playerLink.create({
    data: {
      ownerPlayerId: body.playerId,
      ownerUserId: userId,
      linkedUserId: target.id,
      status: "PENDING",
      backfillShareOnAccept,
    },
  });

  await createNotification({
    userId: target.id,
    causedByUserId: userId,
    linkId: link.id,
    data: {
      type: "link_request_received",
      requesterUsername: player.user.username,
      playerName: player.name,
    },
  });

  captureEvent(session.user.name ?? `userId[${userId}]`, "link requested", {
    linked_username: body.linkedUsername,
    player_name: player.name,
    backfill_share_on_accept: backfillShareOnAccept,
  });

  return NextResponse.json({ link }, { status: 201 });
}
