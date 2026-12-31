import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { findEligibleBackfillEntries } from "@/lib/backfillShareEligibility";

/**
 * How many Sessions a Backfill Share for one of the user's Players would hold
 * right now, for offering one before the Player has an accepted Player Link.
 */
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
  const player = await prisma.player.findUnique({
    where: { id: Number(id), userId },
    select: { id: true },
  });
  if (!player) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const eligible = await findEligibleBackfillEntries(userId, player.id);
  return NextResponse.json({ eligibleCount: eligible.length });
}
