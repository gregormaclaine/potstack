/** A Player's result in a Session. Profit is unknown unless both figures are. */
export interface PlayerResult {
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
}

/** A Player entry the Session has before the edit. */
export interface SessionEntry extends PlayerResult {
  id: number;
  playerId: number;
  /** Whether the entry has a Session Invite not yet answered, alone or in a Backfill Share. */
  hasPendingInvite: boolean;
  /** Whether someone already has the entry as a Shared Session. */
  hasSharedSession: boolean;
}

/** A Player as the edit form submits them. */
export interface SubmittedPlayer {
  playerId: number;
  buyIn?: number | null;
  cashOut?: number | null;
}

export interface SessionEditPlan {
  /** Entries of Players still in the Session whose result changed. */
  update: Array<PlayerResult & { id: number }>;
  /** Players new to the Session. */
  add: Array<PlayerResult & { playerId: number }>;
  /** Entries of Players no longer in the Session. */
  removeEntryIds: number[];
  /**
   * Entries whose pending Session Invite is withdrawn because the edit took their result
   * away: nobody receives a Session with no result of their own. An entry someone already
   * has as a Shared Session is left as it is.
   */
  withdrawInviteEntryIds: number[];
  /** Players to Share the Session with: only the ones new to it, so no Session Invite is sent twice. */
  sharePlayerIds: number[];
}

export function resultOf(player: SubmittedPlayer): PlayerResult {
  const buyIn = player.buyIn ?? null;
  const cashOut = player.cashOut ?? null;
  return { buyIn, cashOut, profit: buyIn != null && cashOut != null ? cashOut - buyIn : null };
}

/** Whether a result is recorded: both figures are known. */
function isRecorded(result: PlayerResult): boolean {
  return result.buyIn !== null && result.cashOut !== null;
}

/**
 * Decides how an edit changes a Session's Player entries in place, so that a
 * Player who stays in the Session keeps their entry, and with it their
 * Session Invite and the recipient's Shared Session.
 */
export function planSessionEdit(edit: {
  entries: SessionEntry[];
  players: SubmittedPlayer[];
  /** Whether the form's Share box is ticked. */
  share: boolean;
}): SessionEditPlan {
  const entryByPlayerId = new Map(edit.entries.map(entry => [entry.playerId, entry]));
  const plan: SessionEditPlan = {
    update: [],
    add: [],
    removeEntryIds: [],
    withdrawInviteEntryIds: [],
    sharePlayerIds: [],
  };

  const seen = new Set<number>();
  for (const player of edit.players) {
    if (seen.has(player.playerId)) continue;
    seen.add(player.playerId);
    const entry = entryByPlayerId.get(player.playerId);
    const result = resultOf(player);
    if (!entry) {
      plan.add.push({ playerId: player.playerId, ...result });
      continue;
    }
    if (
      isRecorded(entry) &&
      !isRecorded(result) &&
      entry.hasPendingInvite &&
      !entry.hasSharedSession
    ) {
      plan.withdrawInviteEntryIds.push(entry.id);
    }
    if (
      result.buyIn !== entry.buyIn ||
      result.cashOut !== entry.cashOut ||
      result.profit !== entry.profit
    ) {
      plan.update.push({ id: entry.id, ...result });
    }
  }

  plan.removeEntryIds = edit.entries.filter(entry => !seen.has(entry.playerId)).map(entry => entry.id);

  if (edit.share) plan.sharePlayerIds = plan.add.map(player => player.playerId);

  return plan;
}
