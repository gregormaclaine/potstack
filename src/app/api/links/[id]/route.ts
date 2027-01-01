import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import {
  createNotification,
  deleteLinkRequestReceivedNotification,
} from "@/lib/createNotification";
import { captureEvent } from "@/lib/posthog";
import { backfillShareParties, backfillSharesOnLinkAccept } from "@/lib/backfillShare";
import { createBackfillShare } from "@/lib/createBackfillShare";
import { loadMatchState } from "@/lib/loadMatchState";
import { countPlayersToMatch } from "@/lib/matching";
import { findEligibleBackfillEntries } from "@/lib/backfillShareEligibility";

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

  const link = await prisma.playerLink.findUnique({ where: { id: Number(id) } });

  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }
  if (link.ownerUserId !== userId && link.linkedUserId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // How many Sessions a Backfill Share from this user would hold right now.
  const parties = backfillShareParties(link, userId);
  const backfillEligibleCount = parties.ok
    ? (await findEligibleBackfillEntries(userId, parties.senderPlayerId)).length
    : 0;

  // The user's own Matches only: the other user's are none of theirs to see or lose.
  const matches = await loadMatchState(link.id, userId);
  const { matched: matchedCount, unmatched: unmatchedCount } = matches.ok
    ? countPlayersToMatch(matches.state)
    : { matched: 0, unmatched: 0 };

  return NextResponse.json({
    link,
    matchedCount,
    unmatchedCount,
    backfillEligibleCount,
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
  const body: {
    action: "accept" | "reject";
    targetPlayerId?: number;
    newPlayerName?: string;
    /** The acceptor's choice to Backfill Share their own Sessions back to the requester. */
    backfillShare?: boolean;
  } = await request.json();

  const link = await prisma.playerLink.findUnique({
    where: { id: Number(id) },
    include: {
      ownerUser:   { select: { username: true } },
      ownerPlayer: { select: { name: true } },
      linkedUser:  { select: { username: true } },
    },
  });
  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }
  if (link.linkedUserId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (link.status !== "PENDING") {
    return NextResponse.json({ error: "Link is not pending" }, { status: 400 });
  }

  if (body.action === "reject") {
    const updated = await prisma.playerLink.update({
      where: { id: Number(id) },
      // The requester's choice to Backfill Share is discarded with the request.
      data: { status: "REJECTED", backfillShareOnAccept: false },
    });

    // Replace the receiver's pending notification with a "rejected by me" one,
    // and notify the requester that their request was rejected.
    await Promise.all([
      deleteLinkRequestReceivedNotification(link.id, userId),
      createNotification({
        userId,
        causedByUserId: userId,
        data: {
          type: "link_rejected_received",
          otherUsername: link.ownerUser.username,
          playerName: link.ownerPlayer.name,
        },
      }),
      createNotification({
        userId: link.ownerUserId,
        causedByUserId: userId,
        data: {
          type: "link_rejected_sent",
          otherUsername: link.linkedUser.username,
          playerName: link.ownerPlayer.name,
        },
      }),
    ]);

    captureEvent(session.user.name ?? `userId[${userId}]`, "link rejected", {
      link_id: Number(id),
    });

    return NextResponse.json({ link: updated });
  }

  // Accept — resolve or create the target player
  let targetPlayerId = body.targetPlayerId ?? null;

  if (!targetPlayerId && body.newPlayerName) {
    const name = body.newPlayerName.trim();
    if (!name) {
      return NextResponse.json({ error: "Player name is required" }, { status: 400 });
    }
    const existing = await prisma.player.findUnique({
      where: { userId_name: { userId, name } },
    });
    if (existing) {
      targetPlayerId = existing.id;
    } else {
      const created = await prisma.player.create({ data: { name, userId } });
      targetPlayerId = created.id;
    }
  }

  if (!targetPlayerId) {
    return NextResponse.json(
      { error: "Must select or create a player to represent the requester" },
      { status: 400 }
    );
  }

  // Verify the chosen player belongs to the current user
  const targetPlayer = await prisma.player.findUnique({
    where: { id: targetPlayerId, userId },
  });
  if (!targetPlayer) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const updated = await prisma.playerLink.update({
    where: { id: Number(id) },
    data: { status: "ACCEPTED", linkedPlayerId: targetPlayerId },
  });

  // Replace the receiver's pending notification and notify both parties.
  await Promise.all([
    deleteLinkRequestReceivedNotification(link.id, userId),
    // Acceptor (linkedUser): "You linked @ownerUsername to your player 'targetPlayer'"
    createNotification({
      userId,
      causedByUserId: userId,
      data: {
        type: "link_accepted",
        otherUsername: link.ownerUser.username,
        myPlayerName: targetPlayer.name,
      },
    }),
    // Requester (ownerUser): "You linked @linkedUsername to your player 'ownerPlayer'"
    createNotification({
      userId: link.ownerUserId,
      causedByUserId: userId,
      data: {
        type: "link_accepted",
        otherUsername: link.linkedUser.username,
        myPlayerName: link.ownerPlayer.name,
      },
    }),
  ]);

  captureEvent(session.user.name ?? `userId[${userId}]`, "link accepted", {
    link_id: Number(id),
    backfill_share: body.backfillShare === true,
  });

  // The Backfill Shares chosen for this link, each from whatever is eligible now and
  // each with its own Notification, Push and tracking event. The link is already
  // accepted, so one that fails is logged, not returned: its sender can still send it
  // from the accepted link.
  for (const { senderUserId, startedFrom } of backfillSharesOnLinkAccept(link, body.backfillShare === true)) {
    try {
      const created = await createBackfillShare({ linkId: link.id, senderUserId });
      if (created.ok) {
        // Tracked as the sender, who for the requester's choice is not the user accepting.
        captureEvent(created.senderUsername, "backfill share created", {
          link_id: link.id,
          backfill_share_id: created.backfillShareId,
          session_count: created.sessionCount,
          started_from: startedFrom,
        });
      }
    } catch (error) {
      console.error(`Backfill Share on accepting link ${link.id} failed`, error);
    }
  }

  return NextResponse.json({ link: updated });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(session.user.id);

  const { id } = await params;

  const link = await prisma.playerLink.findUnique({
    where: { id: Number(id) },
    include: {
      ownerUser:    { select: { username: true } },
      ownerPlayer:  { select: { name: true } },
      linkedUser:   { select: { username: true } },
      linkedPlayer: { select: { name: true } },
    },
  });
  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  const isRequester = link.ownerUserId === userId;
  const isTarget    = link.linkedUserId === userId;

  if (!isRequester && !isTarget) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isRequester && link.status === "PENDING") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.playerLink.delete({ where: { id: Number(id) } });

  // Only fire link_broken notifications for previously-accepted links.
  if (link.status === "ACCEPTED" && link.linkedPlayer) {
    await Promise.all([
      createNotification({
        userId: link.ownerUserId,
        causedByUserId: userId,
        data: {
          type: "link_broken",
          otherUsername:   link.linkedUser.username,
          myPlayerName:    link.ownerPlayer.name,
          theirPlayerName: link.linkedPlayer.name,
        },
      }),
      createNotification({
        userId: link.linkedUserId,
        causedByUserId: userId,
        data: {
          type: "link_broken",
          otherUsername:   link.ownerUser.username,
          myPlayerName:    link.linkedPlayer.name,
          theirPlayerName: link.ownerPlayer.name,
        },
      }),
    ]);
  }

  captureEvent(session.user.name ?? `userId[${userId}]`, "link deleted", {
    link_id: Number(id),
    was_accepted: link.status === "ACCEPTED",
  });

  return NextResponse.json({ success: true });
}
