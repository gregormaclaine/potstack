import { prisma } from "@/lib/prisma";
import { loadAccountPlayers } from "@/lib/loadAccountPlayers";
import { resolveSessionEntries, sessionMatchClashes, sidesOfLink } from "@/lib/matching";
import type { AcceptedSessionClash, AcceptedSessionPlayer } from "@/types";

export interface ResolvedPlayer {
  fromPlayerId: number;
  fromPlayerName: string;
  toPlayerId: number;
  toPlayerName: string;
  resolvedVia: "playerLink" | "equivalence";
  linkedUsername: string | null;
}

export interface UnresolvedPlayer {
  fromPlayerId: number;
  fromPlayerName: string;
  /** The saved Match that doesn't hold in this Session, if that is why it is unresolved. */
  clash: AcceptedSessionClash | null;
}

export interface ResolutionResult {
  /** The invitee's Player for the recorder, or null once the Player Link has been deleted. */
  recorderPlayerId: number | null;
  resolved: ResolvedPlayer[];
  unresolved: UnresolvedPlayer[];
}

/**
 * Resolves all session players (excluding the invitee's own session player) into
 * resolved and unresolved (left for the user to Match) lists.
 *
 * Resolution order:
 *  1. PlayerLink graph — if a session player is linked to a real user and the invitee
 *     also has an accepted link with that user, auto-resolve to the invitee's player.
 *  2. PlayerEquivalence keyed by (fromPlayerId, linkId) — the user's own Matches.
 *
 * Equivalences that would put one Player in the Session twice are left unresolved, as
 * `resolveSessionEntries` decides.
 *
 * `linkId` is null for a Shared Session whose Player Link has been deleted. Its Player
 * Equivalences were deleted with the link, so only the PlayerLink graph applies.
 */
export async function resolveSessionPlayers(
  linkId: number | null,
  sessionPlayerId: number,
  sessionId: number,
  inviteeUserId: number,
): Promise<ResolutionResult> {
  const [sessionPlayers, link] = await Promise.all([
    prisma.sessionPlayer.findMany({
      where: { sessionId },
      include: { player: { select: { id: true, name: true } } },
      orderBy: { id: "asc" },
    }),
    linkId === null
      ? null
      : prisma.playerLink.findUnique({
          where: { id: linkId },
          select: { ownerUserId: true, ownerPlayerId: true, linkedPlayerId: true },
        }),
  ]);

  const recorderPlayerId = link
    ? sidesOfLink(link, inviteeUserId, link.ownerPlayerId, link.linkedPlayerId).mine
    : null;

  const otherPlayers = sessionPlayers.filter(sp => sp.id !== sessionPlayerId);

  if (otherPlayers.length === 0) return { recorderPlayerId, resolved: [], unresolved: [] };

  const otherPlayerIds = otherPlayers.map((sp) => sp.playerId);

  // 1. Try the PlayerLink graph for all session players.
  const linkGraphResolved = await loadAccountPlayers(otherPlayerIds, inviteeUserId);

  // 2. For players not resolved via link graph, check PlayerEquivalence.
  const linkGraphUnresolved = otherPlayerIds.filter((id) => !linkGraphResolved.has(id));
  const equivalenceMap = new Map<number, { id: number; name: string }>();

  if (linkGraphUnresolved.length > 0 && linkId !== null) {
    const equivalences = await prisma.playerEquivalence.findMany({
      where: { fromPlayerId: { in: linkGraphUnresolved }, linkId },
      include: { toPlayer: { select: { id: true, name: true } } },
    });
    for (const eq of equivalences) {
      equivalenceMap.set(eq.fromPlayerId, eq.toPlayer);
    }
  }

  const session = {
    fromPlayerIds: otherPlayerIds,
    recorderPlayerId,
    accountFor: (fromPlayerId: number) => linkGraphResolved.get(fromPlayerId),
    matchFor: (fromPlayerId: number) => equivalenceMap.get(fromPlayerId),
  };
  const entries = resolveSessionEntries(session);
  const clashes = sessionMatchClashes(session);
  const fromNames = new Map(otherPlayers.map((sp) => [sp.playerId, sp.player.name]));

  const resolved: ResolvedPlayer[] = [];
  const unresolved: UnresolvedPlayer[] = [];

  for (const sp of otherPlayers) {
    const from = { fromPlayerId: sp.playerId, fromPlayerName: sp.player.name };
    const entry = entries.get(sp.playerId);
    if (!entry) {
      const clash = clashes.get(sp.playerId);
      unresolved.push({
        ...from,
        clash: clash
          ? {
              toPlayerId: clash.player.id,
              toPlayerName: clash.player.name,
              alreadyPresent: clash.alreadyPresent,
              alsoMatchedNames: clash.alsoMatched.flatMap((id) => fromNames.get(id) ?? []),
            }
          : null,
      });
      continue;
    }
    resolved.push({
      ...from,
      toPlayerId: entry.player.id,
      toPlayerName: entry.player.name,
      resolvedVia: entry.via,
      linkedUsername: entry.via === "playerLink" ? entry.player.username : null,
    });
  }

  return { recorderPlayerId, resolved, unresolved };
}

/** One entry of a Session as stored, with the recorder's Player. */
interface SessionEntry {
  id: number;
  playerId: number;
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
  player: { name: string };
}

/** The entries of a Shared Session as its user sees them, their own among them as `isMe`. */
export function toAcceptedSessionPlayers(
  entries: SessionEntry[],
  ownSessionPlayerId: number,
  { resolved, unresolved }: ResolutionResult,
): AcceptedSessionPlayer[] {
  const resolvedByPlayer = new Map(resolved.map((r) => [r.fromPlayerId, r]));
  const clashes = new Map(unresolved.map((u) => [u.fromPlayerId, u.clash]));

  return entries.map((entry) => {
    const player = resolvedByPlayer.get(entry.playerId);
    return {
      fromPlayerId: entry.playerId,
      fromPlayerName: entry.player.name,
      toPlayerId: player?.toPlayerId ?? null,
      toPlayerName: player?.toPlayerName ?? null,
      buyIn: entry.buyIn,
      cashOut: entry.cashOut,
      profit: entry.profit,
      isMe: entry.id === ownSessionPlayerId,
      resolvedVia: player?.resolvedVia ?? null,
      linkedUsername: player?.linkedUsername ?? null,
      clash: clashes.get(entry.playerId) ?? null,
    };
  });
}
