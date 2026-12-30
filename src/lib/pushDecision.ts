import { describeAcceptedOfBackfillShare } from '@/lib/backfillShare';
import { formatDate } from '@/lib/formatters';
import type { NotificationData } from '@/types';

export interface PushDecisionInput {
  recipientUserId: number;
  causedByUserId: number;
  data: NotificationData;
  /** True when the Notification was created with an explicit past timestamp. */
  backfilled: boolean;
}

export interface PushMessage {
  title: string;
  body: string;
}

/** The Push that should deliver a Notification to its recipient, or null if there should be none. */
export function decidePush({
  recipientUserId,
  causedByUserId,
  data,
  backfilled,
}: PushDecisionInput): PushMessage | null {
  if (recipientUserId === causedByUserId || backfilled) return null;

  switch (data.type) {
    case 'link_request_received':
      return {
        title: 'Link request',
        body: `@${data.requesterUsername} wants to link a player to your account`,
      };
    // The feed words this for the acceptor, but only the requester is ever pushed it.
    case 'link_accepted':
      return { title: 'Link accepted', body: `@${data.otherUsername} accepted your link request` };
    case 'link_rejected_sent':
      return { title: 'Link declined', body: `@${data.otherUsername} declined your link request` };
    case 'link_broken':
      return { title: 'Link removed', body: `@${data.otherUsername} removed their link with you` };

    // Session data can carry buy-in, cash-out and profit. Never put them in a Push.
    case 'session_invite_received':
      return {
        title: 'Session shared',
        body: `@${data.inviterUsername} shared a session with you from ${formatSessionDay(data.sessionDate)}`,
      };
    case 'session_invite_accepted':
      return {
        title: 'Session accepted',
        body: `@${data.otherUsername} accepted your session from ${formatSessionDay(data.sessionDate)}`,
      };
    case 'session_invite_rejected':
      return {
        title: 'Session declined',
        body: `@${data.otherUsername} declined your session from ${formatSessionDay(data.sessionDate)}`,
      };

    case 'backfill_share_received':
      return {
        title: 'Past sessions shared',
        body: `@${data.senderUsername} shared ${countPastSessions(data.sessionCount)} with you`,
      };

    case 'backfill_share_answered':
      return {
        title: data.acceptedCount === 0 ? 'Past sessions declined' : 'Past sessions accepted',
        body: `@${data.otherUsername} accepted ${describeAcceptedOfBackfillShare(data.acceptedCount, data.totalCount)} you shared`,
      };

    // These only ever record the recipient's own action.
    case 'backfill_share_answered_by_me':
    case 'link_rejected_received':
    case 'session_invite_accepted_by_me':
    case 'session_invite_rejected_by_me':
      return null;

    default: {
      const unhandled: never = data;
      return unhandled;
    }
  }
}

/** Session dates are stored as midnight UTC, so drop the time to keep the day right in any server timezone. */
function formatSessionDay(isoDate: string): string {
  return formatDate(isoDate.slice(0, 10), 'd MMM');
}

function countPastSessions(count: number): string {
  return `${count} past ${count === 1 ? 'session' : 'sessions'}`;
}
