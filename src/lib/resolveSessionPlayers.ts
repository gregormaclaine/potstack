import { prisma } from "@/lib/prisma";
import { resolveSessionEntries, sessionMatchClashes } from "@/lib/matching";
import type { AcceptedSessionClash } from "@/types";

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
 * resolved (auto-matched) and unresolved (needs manual mapping) lists.
 *
 * Resolution order:
 *  1. PlayerLink graph — if a session player is linked to a real user and the invitee
 *     also has an accepted link with that user, auto-resolve to the invitee's player.
 *  2. PlayerEquivalence keyed by (fromPlayerId, linkId) — remembered manual mappings.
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
    ? (inviteeUserId === link.ownerUserId ? link.ownerPlayerId : link.linkedPlayerId)
    : null;

  const otherPlayers = sessionPlayers.filter(sp => sp.id !== sessionPlayerId);

  if (otherPlayers.length === 0) return { recorderPlayerId, resolved: [], unresolved: [] };

  const otherPlayerIds = otherPlayers.map((sp) => sp.playerId);

  // 1. Try the PlayerLink graph for all session players.
  const linkGraphResolved = new Map<number, { id: number; name: string; username: string }>();

  {
    const [theirLinksAsOwner, theirLinksAsLinked] = await Promise.all([
      prisma.playerLink.findMany({
        where: { ownerPlayerId: { in: otherPlayerIds }, status: "ACCEPTED" },
        select: { ownerPlayerId: true, linkedUserId: true },
      }),
      prisma.playerLink.findMany({
        where: { linkedPlayerId: { in: otherPlayerIds }, status: "ACCEPTED" },
        select: { linkedPlayerId: true, ownerUserId: true },
      }),
    ]);

    const playerToRealUser = new Map<number, number>();
    for (const tl of theirLinksAsOwner) {
      playerToRealUser.set(tl.ownerPlayerId, tl.linkedUserId);
    }
    for (const tl of theirLinksAsLinked) {
      if (tl.linkedPlayerId !== null) {
        playerToRealUser.set(tl.linkedPlayerId, tl.ownerUserId);
      }
    }

    if (playerToRealUser.size > 0) {
      const theirUserIds = Array.from(new Set(playerToRealUser.values()));

      const myLinks = await prisma.playerLink.findMany({
        where: {
          status: "ACCEPTED",
          OR: [
            { ownerUserId: inviteeUserId, linkedUserId: { in: theirUserIds } },
            { linkedUserId: inviteeUserId, ownerUserId: { in: theirUserIds } },
          ],
        },
        include: {
          ownerPlayer: { select: { id: true, name: true } },
          linkedPlayer: { select: { id: true, name: true } },
          ownerUser: { select: { username: true } },
          linkedUser: { select: { username: true } },
        },
      });

      const myPlayerForUser = new Map<number, { id: number; name: string; username: string }>();
      for (const ml of myLinks) {
        if (ml.ownerUserId === inviteeUserId) {
          myPlayerForUser.set(ml.linkedUserId, { ...ml.ownerPlayer, username: ml.linkedUser.username });
        } else {
          if (ml.linkedPlayer) {
            myPlayerForUser.set(ml.ownerUserId, { ...ml.linkedPlayer, username: ml.ownerUser.username });
          }
        }
      }

      for (const [playerId, realUserId] of playerToRealUser) {
        const myPlayer = myPlayerForUser.get(realUserId);
        if (myPlayer) {
          linkGraphResolved.set(playerId, myPlayer);
        }
      }
    }
  }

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
