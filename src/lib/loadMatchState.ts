import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { buildMatchState, matchParties, type MatchState } from "@/lib/matching";

export type MatchAccessFailure = {
  ok: false;
  reason: "link_not_found" | "not_a_party" | "link_not_accepted";
};

export type LoadMatchStateResult = { ok: true; otherUsername: string; state: MatchState } | MatchAccessFailure;

/**
 * Reads what a user has to Match through one Player Link, for the rules in `matching` to work
 * on: the rows with `listPlayersToMatch`, the unmatched count with `countPlayersToMatch`.
 * Only for a user on either side of an accepted link.
 *
 * `db` is the transaction to read in when the state is about to be changed.
 */
export async function loadMatchState(
  linkId: number,
  userId: number,
  db: Prisma.TransactionClient = prisma,
): Promise<LoadMatchStateResult> {
  const link = await db.playerLink.findUnique({
    where: { id: linkId },
    include: {
      ownerUser: { select: { username: true } },
      linkedUser: { select: { username: true } },
    },
  });
  if (!link) return { ok: false, reason: "link_not_found" };

  const parties = matchParties(link, userId);
  if (!parties.ok) return parties;
  const { otherUserId, myPlayerForOtherId, otherPlayerForMeId } = parties;
  const bothUserIds = [userId, otherUserId];

  const [ownPlayers, sharedSessions, acceptedLinks, equivalences] = await Promise.all([
    db.player.findMany({ where: { userId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.acceptedSession.findMany({
      where: { userId, linkId },
      select: {
        sessionId: true,
        sessionPlayerId: true,
        session: {
          select: {
            date: true,
            players: { select: { id: true, playerId: true, player: { select: { name: true } } } },
          },
        },
      },
    }),
    db.playerLink.findMany({
      where: {
        status: "ACCEPTED",
        OR: [{ ownerUserId: { in: bothUserIds } }, { linkedUserId: { in: bothUserIds } }],
      },
      select: {
        ownerUserId: true,
        ownerPlayerId: true,
        ownerUser: { select: { username: true } },
        linkedUserId: true,
        linkedPlayerId: true,
        linkedUser: { select: { username: true } },
      },
      orderBy: { id: "asc" },
    }),
    db.playerEquivalence.findMany({ where: { linkId }, select: { fromPlayerId: true, toPlayerId: true } }),
  ]);

  const state = buildMatchState({
    userId,
    otherUserId,
    myPlayerForOtherId,
    otherPlayerForMeId,
    ownPlayers,
    sharedSessions: sharedSessions.map(({ sessionId, sessionPlayerId, session }) => ({
      sessionId,
      date: session.date.toISOString(),
      ownSessionPlayerId: sessionPlayerId,
      entries: session.players.map((entry) => ({
        sessionPlayerId: entry.id,
        playerId: entry.playerId,
        playerName: entry.player.name,
      })),
    })),
    acceptedLinks: acceptedLinks.map(({ ownerUser, linkedUser, ...rest }) => ({
      ...rest,
      ownerUsername: ownerUser.username,
      linkedUsername: linkedUser.username,
    })),
    equivalences,
  });

  const otherUser = link.ownerUserId === userId ? link.linkedUser : link.ownerUser;
  return { ok: true, otherUsername: otherUser.username, state };
}
