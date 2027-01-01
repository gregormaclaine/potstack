import { NextResponse } from "next/server";
import type { MatchChange } from "@/lib/matching";
import type { SaveMatchesResult } from "@/lib/saveMatches";

/** The largest id the database can hold; it throws when asked about a larger one. */
const MAX_ID = 2 ** 31 - 1;

/** Whether a value from a request can be the id of a row. */
export function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_ID;
}

/** The target of a change as a request gives it, or undefined if it isn't one. */
export function parseMatchTarget(target: unknown): MatchChange["target"] | undefined {
  if (target === null) return null;
  if (typeof target !== "object" || ("playerId" in target && "newName" in target)) return undefined;
  if ("playerId" in target) return isId(target.playerId) ? { playerId: target.playerId } : undefined;
  if ("newName" in target && typeof target.newName === "string") return { newName: target.newName };
  return undefined;
}

/** The response for a user who can't Match through a Player Link, or whose Save was refused. */
export function matchFailureResponse(failure: Extract<SaveMatchesResult, { ok: false }>) {
  switch (failure.reason) {
    case "link_not_found":
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    case "not_a_party":
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    case "link_not_accepted":
      return NextResponse.json({ error: "Link is not accepted" }, { status: 400 });
    case "refused":
      return NextResponse.json(
        { error: "Some matches can't be saved.", refusals: failure.refusals },
        { status: 422 },
      );
    // Other requests kept changing the user's Players while this one was writing.
    case "conflict":
      return NextResponse.json(
        { error: "Your players changed while you were saving. Try again." },
        { status: 409 },
      );
  }
}
