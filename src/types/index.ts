import type { BackfillShareStatus, SessionInviteStatus } from '@/lib/backfillShare';

export interface PlayerGroup {
  id: number;
  name: string;
  color: string;
}

export interface PlayerBase {
  id: number;
  name: string;
  createdAt: string;
  groupId: number | null;
  group: PlayerGroup | null;
}

export interface PlayerWithStats extends PlayerBase {
  sessionCount: number;
  totalProfit: number;
  avgSessionProfit: number;
}

export interface PlayerBreakdownRow {
  playerId: number;
  name: string;
  group: PlayerGroup | null;
  sessions: number;
  totalBuyIn: number;
  totalCashOut: number;
  profit: number;
  avgProfit: number;
  maxProfit: number;
  maxLoss: number;
  winRate: number;
}

export interface GroupBreakdownRow {
  groupId: number;
  name: string;
  color: string;
  sessions: number;
  totalBuyIn: number;
  totalCashOut: number;
  profit: number;
  avgProfit: number;
  maxProfit: number;
  maxLoss: number;
  winRate: number;
}

export interface SessionPlayerDetail {
  id: number;
  playerId: number;
  playerName: string;
  group?: { id: number; name: string; color: string } | null;
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
}

export interface SessionWithPlayers {
  id: number;
  date: string;
  location: string | null;
  notes: string | null;
  buyIn: number;
  cashOut: number;
  profit: number;
  createdAt: string;
  updatedAt: string;
  players: SessionPlayerDetail[];
  /** Present on accepted session references — excludes row from recentSessions and topPlayers */
  isAcceptedRef?: true;
}

export interface UnifiedSessionPlayer {
  playerId: number | null;
  playerName: string;
  group: { id: number; name: string; color: string } | null;
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
  /** Non-null if this player is linked to another app user account. */
  linkedUsername: string | null;
  /** How the player was resolved to this user's records; null for owned sessions. */
  resolvedVia: 'playerLink' | 'equivalence' | null;
  /** Indicates if the player is the original creator of the session for accepted sessions. */
  isInviter: boolean;
}

export interface UnifiedSession {
  /** Primary key of the underlying record: Session.id for owned, AcceptedSession.id for accepted. */
  id: number;
  /** Always Session.id — use this for lookups against the sessions table. */
  sessionId: number;
  source: 'owned' | 'accepted';
  date: string;
  location: string | null;
  notes: string | null;
  buyIn: number;
  cashOut: number;
  profit: number;
  createdAt: string;
  updatedAt: string;
  players: UnifiedSessionPlayer[];
}

export interface ProfitOverTimePoint {
  date: string;
  sessionProfit: number;
  cumulativeProfit: number;
}

export interface WinLossPoint {
  sessionId: number;
  date: string;
  profit: number;
}

export interface TopPlayer {
  playerId: number;
  name: string;
  sessions: number;
  totalProfit: number | null;
}

export interface DashboardStats {
  totalSessions: number;
  totalProfit: number;
  winRate: number;
  avgProfitPerSession: number;
  biggestWin: number;
  biggestLoss: number;
  profitOverTime: ProfitOverTimePoint[];
  winLossPerSession: WinLossPoint[];
  topPlayers: TopPlayer[];
  recentSessions: UnifiedSession[];
}

export type LinkStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface PlayerLinkSummary {
  id: number;
  status: LinkStatus;
  linkedUsername: string;
  linkedUserAvatar?: string | null;
  playerId: number;
}

export interface ReceivedLinkRequest {
  id: number;
  status: LinkStatus;
  createdAt: string;
  requesterUsername: string;
  requesterAvatar?: string | null;
  playerName: string;
}

export interface SessionInviteItem {
  id: number;
  status: LinkStatus;
  createdAt: string;
  requesterUsername: string;
  requesterAvatar?: string | null;
  playerName: string;
  session: { date: string; location: string | null; notes: string | null };
  sessionPlayer: { buyIn: number | null; cashOut: number | null; profit: number | null };
}

export interface BreakdownStatsItem {
  entityType: 'player' | 'group';
  entityId: number;
  winRateCILow: number;
  winRateCIHigh: number;
  profitProbability: number;
  expectedValue: number;
  sessionCount: number;
  computedAt: string; // ISO string
}

export interface AcceptedSessionRef {
  id: number;
  sessionId: number;
  date: string;
  location: string | null;
  localLocation: string | null;
  notes: string | null;
  localNotes: string | null;
  inviterUsername: string;
  myBuyIn: number | null;
  myCashOut: number | null;
  myProfit: number | null;
  playerCount: number;
  createdAt: string;
  updatedAt: string;
}

/** A saved Match that shows as unmatched in one Shared Session, since its Player would be there twice. */
export interface AcceptedSessionClash {
  toPlayerId: number;
  toPlayerName: string;
  /** Whether that Player is already in the Session, through an account or as its recorder. */
  alreadyPresent: boolean;
  /** The recorder's names for the others in the Session Matched to the same Player. */
  alsoMatchedNames: string[];
}

export interface AcceptedSessionPlayer {
  fromPlayerId: number;
  fromPlayerName: string;
  toPlayerId: number | null;
  toPlayerName: string | null;
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
  isMe: boolean;
  resolvedVia: 'playerLink' | 'equivalence' | null;
  linkedUsername: string | null;
  clash: AcceptedSessionClash | null;
}

// ── Notification system ───────────────────────────────────────────────────────

export type NotificationType =
  | 'link_request_received'
  | 'link_accepted'
  | 'link_rejected_sent' // shown to the requester whose request was rejected
  | 'link_rejected_received' // shown to the person who did the rejecting
  | 'link_broken'
  | 'session_invite_received'
  | 'session_invite_accepted' // shown to session owner
  | 'session_invite_accepted_by_me' // shown to the invitee who accepted
  | 'session_invite_rejected' // shown to session owner
  | 'session_invite_rejected_by_me' // shown to the invitee who rejected
  | 'backfill_share_received' // shown to the recipient of a Backfill Share
  | 'backfill_share_answered' // shown to the sender once the recipient has answered
  | 'backfill_share_answered_by_me'; // shown to the recipient who answered

export type LinkRequestReceivedData = { requesterUsername: string; playerName: string };
export type LinkAcceptedData = { otherUsername: string; myPlayerName: string };
export type LinkRejectedSentData = { otherUsername: string; playerName: string };
export type LinkRejectedReceivedData = { otherUsername: string; playerName: string };
export type LinkBrokenData = { otherUsername: string; myPlayerName: string; theirPlayerName: string };

export type SessionInviteReceivedData = {
  inviterUsername: string;
  sessionDate: string;
  sessionLocation: string | null;
  buyIn: number | null;
  cashOut: number | null;
  profit: number | null;
};
export type SessionInviteAcceptedData = {
  otherUsername: string;
  sessionDate: string;
  sessionLocation: string | null;
};
export type SessionInviteAcceptedByMeData = {
  otherUsername: string;
  sessionDate: string;
  sessionLocation: string | null;
  acceptedSessionId: number;
};
export type SessionInviteRejectedData = {
  otherUsername: string;
  sessionDate: string;
  sessionLocation: string | null;
};
export type SessionInviteRejectedByMeData = {
  otherUsername: string;
  sessionDate: string;
  sessionLocation: string | null;
  /**
   * Set when the user declined nothing: the Session Invite could never be accepted, as its
   * entry was already another user's Shared Session, and was resolved for them.
   */
  noLongerAvailable?: boolean;
};

/** `sessionCount` is how many Sessions the Backfill Share held when it was sent. */
export type BackfillShareReceivedData = { senderUsername: string; sessionCount: number };

/**
 * How a Backfill Share was answered. `totalCount` is how many Sessions it still held
 * when answered, and `otherUsername` is the user on the other side of it.
 */
export type BackfillShareAnsweredData = {
  otherUsername: string;
  acceptedCount: number;
  totalCount: number;
};

export type NotificationData =
  | ({ type: 'link_request_received' } & LinkRequestReceivedData)
  | ({ type: 'link_accepted' } & LinkAcceptedData)
  | ({ type: 'link_rejected_sent' } & LinkRejectedSentData)
  | ({ type: 'link_rejected_received' } & LinkRejectedReceivedData)
  | ({ type: 'link_broken' } & LinkBrokenData)
  | ({ type: 'session_invite_received' } & SessionInviteReceivedData)
  | ({ type: 'session_invite_accepted' } & SessionInviteAcceptedData)
  | ({ type: 'session_invite_accepted_by_me' } & SessionInviteAcceptedByMeData)
  | ({ type: 'session_invite_rejected' } & SessionInviteRejectedData)
  | ({ type: 'session_invite_rejected_by_me' } & SessionInviteRejectedByMeData)
  | ({ type: 'backfill_share_received' } & BackfillShareReceivedData)
  | ({ type: 'backfill_share_answered' } & BackfillShareAnsweredData)
  | ({ type: 'backfill_share_answered_by_me' } & BackfillShareAnsweredData);

export interface CumulativePlayerPoint {
  sessionIndex: number;
  date: string;
  [playerKey: string]: number | string; // "me" or "player_{id}" keys
}

export interface CumulativePlayerMeta {
  key: string; // "me" or "player_42"
  name: string; // display name
  color: string; // hex color e.g. "#10b981"
}

export interface GroupSessionDetail {
  sessionId: number;
  date: string;
  totalPlayers: number; // all players including user
  nonGroupPlayers: number; // opponents NOT in the selected group
  totalOnTable: number; // sum of all known buy-ins (user + non-null opponent buy-ins)
  groupNet: number; // sum of user profit + known group-member opponent profits
}

/** A fully-fetched notification row ready for the frontend. */
export interface NotificationRow {
  id: number;
  type: NotificationType;
  read: boolean;
  createdAt: string;
  data: NotificationData;
  // FK ids — null means the record was deleted
  sessionId: number | null;
  linkId: number | null;
  inviteId: number | null;
  backfillShareId: number | null;
  // Live FK status — null means the record was deleted
  link: { status: string } | null;
  invite: { status: SessionInviteStatus } | null;
  /** `sessionCount` is how many Sessions the Backfill Share still holds. */
  backfillShare: { status: BackfillShareStatus; sessionCount: number } | null;
}

export interface PokerEvent {
  id: number;
  name: string;
  startDate: string; // ISO
  endDate: string; // ISO
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEventBody {
  name: string;
  startDate: string;
  endDate: string;
  color?: string;
}

export interface UpdateEventBody {
  name?: string;
  startDate?: string;
  endDate?: string;
  color?: string;
}

export interface CreateSessionBody {
  date: string;
  location?: string;
  notes?: string;
  buyIn: number;
  cashOut: number;
  players?: Array<{
    playerId: number;
    buyIn?: number | null;
    cashOut?: number | null;
  }>;
  /** If true, skip generating session invites entirely. */
  skipInvites?: boolean;
  /**
   * Player IDs for which a link was created during this form session.
   * These get invites even if the link is still PENDING.
   */
  pendingLinkPlayerIds?: number[];
}
