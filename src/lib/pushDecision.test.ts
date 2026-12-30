import { describe, expect, it } from 'vitest';
import { decidePush } from '@/lib/pushDecision';
import type { NotificationData, NotificationType } from '@/types';

const SAM = 1;
const ALEX = 2;

type DataOf<T extends NotificationType> = Extract<NotificationData, { type: T }>;

const session = { sessionDate: '2025-12-12T00:00:00.000Z', sessionLocation: 'The Vic' };

/** One Notification of every type, each about @sam. Adding a type without a fixture fails to compile. */
const notifications: { [T in NotificationType]: DataOf<T> } = {
  link_request_received: { type: 'link_request_received', requesterUsername: 'sam', playerName: 'Big Al' },
  link_accepted: { type: 'link_accepted', otherUsername: 'sam', myPlayerName: 'Sammy' },
  link_rejected_sent: { type: 'link_rejected_sent', otherUsername: 'sam', playerName: 'Sammy' },
  link_rejected_received: { type: 'link_rejected_received', otherUsername: 'sam', playerName: 'Big Al' },
  link_broken: {
    type: 'link_broken',
    otherUsername: 'sam',
    myPlayerName: 'Sammy',
    theirPlayerName: 'Big Al',
  },
  session_invite_received: {
    type: 'session_invite_received',
    inviterUsername: 'sam',
    ...session,
    buyIn: 4321,
    cashOut: 9876,
    profit: 5555,
  },
  session_invite_accepted: { type: 'session_invite_accepted', otherUsername: 'sam', ...session },
  session_invite_accepted_by_me: {
    type: 'session_invite_accepted_by_me',
    otherUsername: 'sam',
    ...session,
    acceptedSessionId: 7,
  },
  session_invite_rejected: { type: 'session_invite_rejected', otherUsername: 'sam', ...session },
  session_invite_rejected_by_me: { type: 'session_invite_rejected_by_me', otherUsername: 'sam', ...session },
  backfill_share_received: { type: 'backfill_share_received', senderUsername: 'sam', sessionCount: 12 },
  backfill_share_answered: {
    type: 'backfill_share_answered',
    otherUsername: 'sam',
    acceptedCount: 9,
    totalCount: 12,
  },
  backfill_share_answered_by_me: {
    type: 'backfill_share_answered_by_me',
    otherUsername: 'sam',
    acceptedCount: 9,
    totalCount: 12,
  },
};

const everyNotification = Object.values(notifications);

/** The Push for a Notification that Sam caused and Alex receives. */
function pushFromSamToAlex(data: NotificationData) {
  return decidePush({ recipientUserId: ALEX, causedByUserId: SAM, backfilled: false, data });
}

describe('decidePush', () => {
  it.each<[NotificationType, string]>([
    ['link_request_received', '@sam wants to link a player to your account'],
    ['link_accepted', '@sam accepted your link request'],
    ['link_rejected_sent', '@sam declined your link request'],
    ['link_broken', '@sam removed their link with you'],
    ['session_invite_received', '@sam shared a session with you from 12 Dec'],
    ['session_invite_accepted', '@sam accepted your session from 12 Dec'],
    ['session_invite_rejected', '@sam declined your session from 12 Dec'],
    ['backfill_share_received', '@sam shared 12 past sessions with you'],
    ['backfill_share_answered', '@sam accepted 9 of the 12 past sessions you shared'],
  ])('tells the recipient what the other user did: %s', (type, body) => {
    const push = pushFromSamToAlex(notifications[type]);

    expect(push?.body).toBe(body);
    expect(push?.title).toBeTruthy();
  });

  it('words an accepted link for the requester, not the acceptor as the feed does', () => {
    const push = pushFromSamToAlex(notifications.link_accepted);

    expect(push?.body).toBe('@sam accepted your link request');
    expect(push?.body).not.toContain('You linked');
  });

  it('never shows money from a shared Session', () => {
    const push = pushFromSamToAlex(notifications.session_invite_received);
    if (!push) throw new Error('expected a Push');

    const lockScreen = `${push.title} ${push.body}`;
    expect(lockScreen).not.toMatch(/4,?321|9,?876|5,?555/);
    expect(lockScreen).not.toMatch(/\p{Currency_Symbol}/u);
  });

  it('says "session" for a Backfill Share of a single Session', () => {
    const push = pushFromSamToAlex({ ...notifications.backfill_share_received, sessionCount: 1 });

    expect(push?.body).toBe('@sam shared 1 past session with you');
  });

  it('tells the sender of a Backfill Share when none of it was accepted', () => {
    const push = pushFromSamToAlex({ ...notifications.backfill_share_answered, acceptedCount: 0 });

    expect(push?.title).toBe('Past sessions declined');
    expect(push?.body).toBe('@sam accepted none of the 12 past sessions you shared');
  });

  it('tells the sender of a Backfill Share when all of it was accepted', () => {
    const push = pushFromSamToAlex({ ...notifications.backfill_share_answered, acceptedCount: 12 });

    expect(push?.title).toBe('Past sessions accepted');
    expect(push?.body).toBe('@sam accepted all 12 past sessions you shared');
  });

  it('says "session" for an answered Backfill Share of a single Session', () => {
    const push = pushFromSamToAlex({
      ...notifications.backfill_share_answered,
      acceptedCount: 1,
      totalCount: 1,
    });

    expect(push?.body).toBe('@sam accepted the 1 past session you shared');
  });

  it("never pushes the recipient's own record of answering a Backfill Share, whoever caused it", () => {
    expect(pushFromSamToAlex(notifications.backfill_share_answered_by_me)).toBeNull();
  });

  it('puts nothing but the counts and the username in the Push for an answered Backfill Share', () => {
    const push = pushFromSamToAlex(notifications.backfill_share_answered);
    if (!push) throw new Error('expected a Push');

    expect(`${push.title} ${push.body}`.match(/\d+/g)).toEqual(['9', '12']);
  });

  it.each(everyNotification)('never shows a currency symbol: $type', data => {
    const push = pushFromSamToAlex(data);

    if (push) expect(`${push.title} ${push.body}`).not.toMatch(/\p{Currency_Symbol}/u);
  });

  it.each(everyNotification)('does not push a user their own action: $type', data => {
    expect(
      decidePush({ recipientUserId: SAM, causedByUserId: SAM, backfilled: false, data }),
    ).toBeNull();
  });

  it.each(everyNotification)('does not push a backfilled Notification: $type', data => {
    expect(
      decidePush({ recipientUserId: ALEX, causedByUserId: SAM, backfilled: true, data }),
    ).toBeNull();
  });
});
