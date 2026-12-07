import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { AI } from './ai';
import { GAME } from './config';
import { ROSTER, rosterFor } from './roster';
import { courseDefinition } from '../track';

const SHIPPED = rosterFor(courseDefinition('slice'), ROSTER);

/**
 * The numbers that carry the game's balance, pinned at their shipped values. Changing one is a
 * deliberate act: run `npm run balance`, update the value here and the comment beside it in the
 * same commit. (The shape tests elsewhere read their bounds from TUNING, so a typo in a tuning
 * value would pass them; this file is what notices.)
 */
describe('the balance numbers as shipped (balance round 3)', () => {
  it('the bunch', () => {
    const strengths = Object.fromEntries(ROSTER.map((r) => [r.id, r.strength]));
    expect(strengths).toEqual({
      you: 1,
      diesel: 1.097,
      feather: 1.053,
      metronome: 1.063,
      limpet: 1.063,
      rookie: 1.019,
    });
    expect(SHIPPED.find((r) => r.id === 'limpet')!.attacksAt).toEqual([1060, 1820, 1850, 1875]);
    expect(SHIPPED.find((r) => r.id === 'rookie')!.attacksAt).toEqual([420, 700, 1860]);
    expect(GAME.aiAttackShare).toBe(1);
  });
  it('the draft', () => {
    expect(TUNING.draft).toEqual({ minGap: 1.5, maxGap: 10, maxLateral: 0.9, maxReduction: 0.85 });
  });
  it('the catch-up help (from 0.45 s at 12 riders: the honest rider wins 1.5 to 1.6 shares, was 0.68 at 0.8)', () => {
    expect(GAME.chase).toEqual({ from: 0.45, full: 1.4, bonus: 1.1, taper: 1 });
  });
  it('boosts', () => {
    expect(TUNING.effort.attackPower).toBe(1.6);
    expect(TUNING.effort.stackPower).toBe(0.6);
    expect(TUNING.effort.attackDuration).toBe(4);
    expect(TUNING.effort.startMatches).toBe(3);
  });
  it('the ref', () => {
    expect(TUNING.penalty.holdTime).toBe(1.5);
    expect(TUNING.penalty.penaltySeconds).toBe(1);
    expect(TUNING.penalty.heldSpeedFactor).toBe(0.5);
    expect(GAME.moto.bustCloseSpeed).toBe(80);
  });
  it('the AI’s lanes at the hand-up', () => {
    expect([AI.passRoom, AI.bottleApproach, AI.bottleLane, AI.laneMax]).toEqual([
      0.65, 130, 3.0, 3.3,
    ]);
  });
});
