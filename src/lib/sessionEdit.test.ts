import { describe, expect, it } from 'vitest';
import { planSessionEdit } from '@/lib/sessionEdit';

const ALEX = 10;
const BO = 11;
const CAT = 12;

/** Neither Shared nor accepted: what an entry is until its Session is Shared. */
const notShared = { hasPendingInvite: false, hasSharedSession: false };

/** The Session before the edit: Alex lost 30 and Bo broke even. */
const alexEntry = { id: 500, playerId: ALEX, buyIn: 50, cashOut: 20, profit: -30, ...notShared };
const boEntry = { id: 501, playerId: BO, buyIn: 50, cashOut: 50, profit: 0, ...notShared };
const before = [alexEntry, boEntry];

const alexUnchanged = { playerId: ALEX, buyIn: 50, cashOut: 20 };
const boUnchanged = { playerId: BO, buyIn: 50, cashOut: 50 };

describe('planSessionEdit', () => {
  it('keeps the entry of a Player who is still in the Session and gives it the edited result', () => {
    const plan = planSessionEdit({
      entries: before,
      players: [{ playerId: ALEX, buyIn: 100, cashOut: 20 }, boUnchanged],
      share: true,
    });

    expect(plan.update).toEqual([{ id: 500, buyIn: 100, cashOut: 20, profit: -80 }]);
    expect(plan.removeEntryIds).toEqual([]);
    expect(plan.add).toEqual([]);
  });

  it('removes the entry of a Player taken out of the Session', () => {
    const plan = planSessionEdit({ entries: before, players: [boUnchanged], share: true });

    expect(plan.removeEntryIds).toEqual([500]);
    expect(plan.update).toEqual([]);
  });

  it('adds an entry for a Player new to the Session', () => {
    const plan = planSessionEdit({
      entries: before,
      players: [alexUnchanged, boUnchanged, { playerId: CAT, buyIn: 20, cashOut: 65 }],
      share: true,
    });

    expect(plan.add).toEqual([{ playerId: CAT, buyIn: 20, cashOut: 65, profit: 45 }]);
    expect(plan.update).toEqual([]);
    expect(plan.removeEntryIds).toEqual([]);
  });

  it('shares the Session with only the Players new to it when the Share box is ticked', () => {
    const plan = planSessionEdit({
      entries: before,
      players: [{ playerId: ALEX, buyIn: 100, cashOut: 20 }, boUnchanged, { playerId: CAT }],
      share: true,
    });

    expect(plan.sharePlayerIds).toEqual([CAT]);
  });

  it('shares the Session with nobody when the Share box is not ticked', () => {
    const plan = planSessionEdit({
      entries: before,
      players: [alexUnchanged, boUnchanged, { playerId: CAT }],
      share: false,
    });

    expect(plan.sharePlayerIds).toEqual([]);
    expect(plan.add).toEqual([{ playerId: CAT, buyIn: null, cashOut: null, profit: null }]);
  });

  it('counts a Player submitted twice once, with their first result', () => {
    const plan = planSessionEdit({
      entries: before,
      players: [alexUnchanged, boUnchanged, { playerId: CAT, buyIn: 20, cashOut: 65 }, { playerId: CAT }],
      share: true,
    });

    expect(plan.add).toEqual([{ playerId: CAT, buyIn: 20, cashOut: 65, profit: 45 }]);
    expect(plan.sharePlayerIds).toEqual([CAT]);
  });

  describe('an edit that takes away the result of a Player still in the Session', () => {
    const alexInvited = { ...alexEntry, hasPendingInvite: true };

    it('withdraws their pending Session Invite, since nobody receives a Session with no result of their own', () => {
      const plan = planSessionEdit({
        entries: [alexInvited, boEntry],
        players: [{ playerId: ALEX }, boUnchanged],
        share: true,
      });

      expect(plan.withdrawInviteEntryIds).toEqual([500]);
      expect(plan.update).toEqual([{ id: 500, buyIn: null, cashOut: null, profit: null }]);
      expect(plan.removeEntryIds).toEqual([]);
    });

    it.each([
      ['buy-in', { playerId: ALEX, cashOut: 20 }],
      ['cash-out', { playerId: ALEX, buyIn: 50 }],
    ])('withdraws it when only the %s is taken away', (_missing, alexEdited) => {
      const plan = planSessionEdit({ entries: [alexInvited, boEntry], players: [alexEdited, boUnchanged], share: true });

      expect(plan.withdrawInviteEntryIds).toEqual([500]);
    });

    it('keeps the pending Session Invite of a Player whose result only changed', () => {
      const plan = planSessionEdit({
        entries: [alexInvited, boEntry],
        players: [{ playerId: ALEX, buyIn: 100, cashOut: 0 }, boUnchanged],
        share: true,
      });

      expect(plan.withdrawInviteEntryIds).toEqual([]);
    });

    it('has nothing to withdraw from an entry with no pending Session Invite', () => {
      const plan = planSessionEdit({ entries: before, players: [{ playerId: ALEX }, boUnchanged], share: true });

      expect(plan.withdrawInviteEntryIds).toEqual([]);
    });

    it('leaves alone an entry someone already has as a Shared Session', () => {
      const alexAccepted = { ...alexEntry, hasPendingInvite: true, hasSharedSession: true };
      const plan = planSessionEdit({ entries: [alexAccepted, boEntry], players: [{ playerId: ALEX }, boUnchanged], share: true });

      expect(plan.withdrawInviteEntryIds).toEqual([]);
    });
  });
});
