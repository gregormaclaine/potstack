import { describe, expect, it } from 'vitest';
import { blockedSessionIds, sharedSessionBlock } from './sharedSessionBlock';

const ME = 1;
const SOMEONE_ELSE = 2;

describe('sharedSessionBlock', () => {
  it('does not block a Session Invite when nobody has the Session or the entry as a Shared Session', () => {
    expect(sharedSessionBlock([], ME)).toBeNull();
  });

  it('says the Session is already theirs when the user has it as a Shared Session', () => {
    expect(sharedSessionBlock([{ userId: ME }], ME)).toBe('already_yours');
  });

  it("says the Session is no longer available when the entry is another user's Shared Session", () => {
    expect(sharedSessionBlock([{ userId: SOMEONE_ELSE }], ME)).toBe('no_longer_available');
  });

  it('says the Session is already theirs when both the user and another user have it', () => {
    expect(sharedSessionBlock([{ userId: SOMEONE_ELSE }, { userId: ME }], ME)).toBe('already_yours');
  });
});

describe('blockedSessionIds', () => {
  it("sorts the Sessions that cannot be accepted into the user's own and the ones no longer available", () => {
    const blocked = blockedSessionIds(
      [
        { sessionId: 10, userId: ME },
        { sessionId: 20, userId: SOMEONE_ELSE },
        { sessionId: 30, userId: SOMEONE_ELSE },
        { sessionId: 30, userId: ME },
      ],
      ME,
    );

    expect(blocked).toEqual({ alreadySharedSessionIds: [10, 30], noLongerAvailableSessionIds: [20] });
  });

  it('blocks nothing when there are no Shared Sessions in the way', () => {
    expect(blockedSessionIds([], ME)).toEqual({ alreadySharedSessionIds: [], noLongerAvailableSessionIds: [] });
  });
});
