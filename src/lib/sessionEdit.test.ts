import { describe, expect, it } from 'vitest';
import { planSessionEdit } from '@/lib/sessionEdit';

const ALEX = 10;
const BO = 11;
const CAT = 12;

/** The Session before the edit: Alex lost 30 and Bo broke even. */
const alexEntry = { id: 500, playerId: ALEX, buyIn: 50, cashOut: 20, profit: -30 };
const boEntry = { id: 501, playerId: BO, buyIn: 50, cashOut: 50, profit: 0 };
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
});
