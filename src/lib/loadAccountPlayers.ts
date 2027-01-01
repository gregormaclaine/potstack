import { prisma } from '@/lib/prisma';
import { resolveAccounts, sidesOfLink } from '@/lib/matching';
import type { PlayerGroup } from '@/types';

/** One of the user's own Players, standing for an account. */
export interface AccountPlayer {
  id: number;
  name: string;
  group: PlayerGroup | null;
  username: string;
}

const playerSelect = {
  select: { id: true, name: true, group: { select: { id: true, name: true, color: true } } },
} as const;

/**
 * Which of the user's own Players each of these Players of other users is through an account:
 * both stand for a user this one has an accepted Player Link with.
 */
export async function loadAccountPlayers(fromPlayerIds: number[], userId: number): Promise<Map<number, AccountPlayer>> {
  if (fromPlayerIds.length === 0) return new Map();

  const [asOwner, asLinked] = await Promise.all([
    prisma.playerLink.findMany({
      where: { ownerPlayerId: { in: fromPlayerIds }, status: 'ACCEPTED' },
      select: { ownerPlayerId: true, linkedUserId: true },
    }),
    prisma.playerLink.findMany({
      where: { linkedPlayerId: { in: fromPlayerIds }, status: 'ACCEPTED' },
      select: { linkedPlayerId: true, ownerUserId: true },
    }),
  ]);
  const theirs = [
    ...asOwner.map(link => ({ playerId: link.ownerPlayerId, userId: link.linkedUserId })),
    ...asLinked.flatMap(link =>
      link.linkedPlayerId === null ? [] : [{ playerId: link.linkedPlayerId, userId: link.ownerUserId }],
    ),
  ];
  if (theirs.length === 0) return new Map();

  const accountIds = [...new Set(theirs.map(row => row.userId))];
  const myLinks = await prisma.playerLink.findMany({
    where: {
      status: 'ACCEPTED',
      OR: [
        { ownerUserId: userId, linkedUserId: { in: accountIds } },
        { linkedUserId: userId, ownerUserId: { in: accountIds } },
      ],
    },
    select: {
      ownerUserId: true,
      linkedUserId: true,
      ownerPlayer: playerSelect,
      linkedPlayer: playerSelect,
      ownerUser: { select: { username: true } },
      linkedUser: { select: { username: true } },
    },
  });
  const mine = myLinks.flatMap(link => {
    const player = sidesOfLink(link, userId, link.ownerPlayer, link.linkedPlayer).mine;
    if (!player) return [];
    const [accountId, account] =
      link.ownerUserId === userId ? [link.linkedUserId, link.linkedUser] : [link.ownerUserId, link.ownerUser];
    return [{ userId: accountId, player: { ...player, username: account.username } }];
  });

  return resolveAccounts(theirs, mine);
}
