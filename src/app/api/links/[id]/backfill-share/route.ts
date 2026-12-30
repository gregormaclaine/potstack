import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { createBackfillShare } from "@/lib/createBackfillShare";

/** Sends a Backfill Share of the user's own Sessions through an already-accepted Player Link. */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = Number(session.user.id);

  const { id } = await params;

  const linkId = Number(id);

  const result = await createBackfillShare({ linkId, senderUserId: userId });

  if (result.ok) {
    captureEvent(result.senderUsername, "backfill share created", {
      link_id: linkId,
      backfill_share_id: result.backfillShareId,
      session_count: result.sessionCount,
      started_from: "accepted_link",
    });

    return NextResponse.json(
      { backfillShare: { id: result.backfillShareId }, sessionCount: result.sessionCount },
      { status: 201 },
    );
  }

  switch (result.reason) {
    case "link_not_found":
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    case "not_a_party":
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    case "link_not_accepted":
      return NextResponse.json({ error: "Link is not accepted" }, { status: 400 });
    // Other requests kept changing what is eligible while this one was writing.
    case "conflict":
      return NextResponse.json(
        { error: "These sessions changed while they were being shared. Try again." },
        { status: 409 },
      );
    // Not an error: everything was already Shared, so there is nothing to create.
    case "nothing_eligible":
      return NextResponse.json({ backfillShare: null, sessionCount: 0 });
  }
}
