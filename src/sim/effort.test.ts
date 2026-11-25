import { TUNING } from './tuning';
import { describe, expect, it } from 'vitest';
import {
  attack,
  canAttack,
  drinkBottle,
  newEffort,
  powerMultiplier,
  tickEffort,
  type Effort,
} from './effort';

const flat = { grade: 0, draftReduction: 0 };

const T = TUNING.effort;

describe('newEffort / canAttack / attack', () => {
  it('starts full with 3 matches', () => {
    expect(newEffort()).toEqual({ legs: 1, matches: 3, attackTimeLeft: 0 });
    expect(newEffort(5).matches).toBe(5);
  });
  it('attack spends one match and its Legs cost and starts a 4 s attack', () => {
    const e = Object.freeze(newEffort());
    const a = attack(e);
    expect(a.matches).toBe(2);
    expect(a.legs).toBeCloseTo(1 - T.attackMatchCost, 12);
    expect(a.attackTimeLeft).toBe(4);
    expect(e).toEqual({ legs: 1, matches: 3, attackTimeLeft: 0 });
  });
  it('attack with 0 matches returns the same state', () => {
    const e = newEffort(0);
    expect(canAttack(e)).toBe(false);
    expect(attack(e)).toBe(e);
  });
  it('attack while attacking returns the same state', () => {
    const a = attack(newEffort());
    expect(canAttack(a)).toBe(false);
    expect(attack(a)).toBe(a);
  });
  it('attack with legs < 0.15 floors legs at 0 but still spends the match', () => {
    const a = attack({ legs: 0.1, matches: 1, attackTimeLeft: 0 });
    expect(a.legs).toBe(0);
    expect(a.matches).toBe(0);
  });
});

describe('drinkBottle', () => {
  it('adds 0.35 legs', () => {
    expect(drinkBottle({ legs: 0.5, matches: 1, attackTimeLeft: 0 }).legs).toBeCloseTo(0.85, 12);
  });
  it('caps at 1 (bottle at legs 0.9)', () => {
    expect(drinkBottle({ legs: 0.9, matches: 1, attackTimeLeft: 0 }).legs).toBe(1);
  });
});

describe('powerMultiplier', () => {
  it('is 1 when fresh and not attacking', () => {
    expect(powerMultiplier(newEffort())).toBe(1);
  });
  it('is the attack power while attacking', () => {
    expect(powerMultiplier({ legs: 1, matches: 0, attackTimeLeft: 1 })).toBe(T.attackPower);
    expect(T.attackPower).toBeGreaterThan(1);
  });
  it('fatigue factor: 1 at the threshold, the floor at legs 0, linear between', () => {
    const at = (legs: number): Effort => ({ legs, matches: 0, attackTimeLeft: 0 });
    expect(powerMultiplier(at(T.fatigueThreshold))).toBe(1);
    expect(powerMultiplier(at(0))).toBeCloseTo(T.fatigueFloor, 12);
    expect(powerMultiplier(at(T.fatigueThreshold / 2))).toBeCloseTo((1 + T.fatigueFloor) / 2, 12);
  });
  it('multiplies attack and fatigue', () => {
    expect(powerMultiplier({ legs: 0, matches: 0, attackTimeLeft: 1 })).toBeCloseTo(
      T.attackPower * T.fatigueFloor,
      12,
    );
  });
});

describe('tickEffort', () => {
  it('drains at the base rate on the flat', () => {
    expect(tickEffort(newEffort(), 10, flat).legs).toBeCloseTo(1 - T.baseDrain * 10, 12);
  });
  it('adds climb drain in proportion to the grade', () => {
    expect(tickEffort(newEffort(), 1, { grade: 0.08, draftReduction: 0 }).legs).toBeCloseTo(
      1 - T.baseDrain - T.climbDrain * 0.08,
      12,
    );
  });
  it('a full draft cuts drain by the draft saving on a ramp too steep to recover on', () => {
    const steep = T.draftRecoveryMaxGrade + 0.02;
    const a = tickEffort(newEffort(), 10, { grade: steep, draftReduction: 0.3 });
    const b = tickEffort(newEffort(), 10, { grade: steep, draftReduction: 0 });
    expect(1 - a.legs).toBeCloseTo((1 - b.legs) * (1 - T.draftSaving), 12);
  });
  it('recovers on descents steeper than -3%, not at exactly -3%', () => {
    const e: Effort = { legs: 0.5, matches: 0, attackTimeLeft: 0 };
    expect(tickEffort(e, 10, { grade: -0.0301, draftReduction: 0 }).legs).toBeCloseTo(
      0.5 + T.recoveryRate * 10,
      12,
    );
    expect(tickEffort(e, 10, { grade: -0.03, draftReduction: 0 }).legs).toBeCloseTo(
      0.5 - T.baseDrain * 10,
      12,
    );
  });
  it('counts attackTimeLeft down and floors at 0', () => {
    const a = attack(newEffort());
    expect(tickEffort(a, 1.5, flat).attackTimeLeft).toBeCloseTo(2.5, 12);
    expect(tickEffort(a, 9, flat).attackTimeLeft).toBe(0);
  });
  it('clamps legs to [0, 1]', () => {
    expect(tickEffort({ legs: 0.001, matches: 0, attackTimeLeft: 0 }, 10, flat).legs).toBe(0);
    expect(
      tickEffort({ legs: 1, matches: 0, attackTimeLeft: 0 }, 10, { grade: -0.1, draftReduction: 0 })
        .legs,
    ).toBe(1);
  });
  it('does not mutate its input', () => {
    const e = Object.freeze(newEffort());
    tickEffort(e, 1, flat);
    expect(e.legs).toBe(1);
  });
});

describe('tickEffort robustness', () => {
  it('an attack ends after exactly 240 ticks at dt = 1/60', () => {
    let e = attack(newEffort());
    for (let i = 1; i <= 240; i++) {
      e = tickEffort(e, 1 / 60, flat);
      expect(e.attackTimeLeft > 0).toBe(i < 240);
    }
    expect(canAttack({ ...e, matches: 1 })).toBe(true);
  });
  it('an over-range draft ratio cannot make legs rise', () => {
    const e: Effort = { legs: 0.5, matches: 0, attackTimeLeft: 0 };
    expect(tickEffort(e, 10, { grade: 0.1, draftReduction: 0.6 }).legs).toBeLessThanOrEqual(0.5);
    expect(tickEffort(e, 10, { grade: 0.1, draftReduction: 0.6 }).legs).toBeCloseTo(
      tickEffort(e, 10, { grade: 0.1, draftReduction: 0.3 }).legs,
      12,
    );
    expect(tickEffort(e, 10, { grade: 0.1, draftReduction: -1 }).legs).toBeCloseTo(
      tickEffort(e, 10, { grade: 0.1, draftReduction: 0 }).legs,
      12,
    );
  });
  it('ignores non-finite or non-positive dt', () => {
    const e = attack(newEffort());
    for (const dt of [0, -1, NaN, Infinity]) expect(tickEffort(e, dt, flat)).toBe(e);
  });
});

describe('steady 8% climb for 50 s', () => {
  const run = (draftReduction: number): number => {
    let e = newEffort();
    for (let i = 0; i < 500; i++) e = tickEffort(e, 0.1, { grade: 0.08, draftReduction });
    return e.legs;
  };
  it('a full draft ends with strictly more legs; the wind rider is still above 0', () => {
    const drafting = run(0.3);
    const wind = run(0);
    expect(drafting).toBeGreaterThan(wind);
    expect(wind).toBeGreaterThan(0);
  });
});

describe('recovery in the wheels', () => {
  it('refills Legs slowly in a full draft on the flat, and never in the wind', () => {
    const tired: Effort = { legs: 0.5, matches: 0, attackTimeLeft: 0 };
    const sheltered = tickEffort(tired, 10, {
      grade: 0,
      draftReduction: TUNING.draft.maxReduction,
    });
    const exposed = tickEffort(tired, 10, { grade: 0, draftReduction: 0 });
    expect(sheltered.legs).toBeGreaterThan(0.5);
    expect(exposed.legs).toBeLessThan(0.5);
  });

  it('scales with how deep in the draft you are', () => {
    const tired: Effort = { legs: 0.5, matches: 0, attackTimeLeft: 0 };
    const full = tickEffort(tired, 10, {
      grade: 0,
      draftReduction: TUNING.draft.maxReduction,
    }).legs;
    const half = tickEffort(tired, 10, {
      grade: 0,
      draftReduction: TUNING.draft.maxReduction / 2,
    }).legs;
    expect(full).toBeGreaterThan(half);
  });

  it('still costs Legs to sit in on a steep ramp: shelter helps, it is not free', () => {
    const tired: Effort = { legs: 0.5, matches: 0, attackTimeLeft: 0 };
    const steep = tickEffort(tired, 10, { grade: 0.14, draftReduction: TUNING.draft.maxReduction });
    expect(steep.legs).toBeLessThan(0.5);
  });

  it('recovers quickly while easing off, wherever you are', () => {
    const tired: Effort = { legs: 0.3, matches: 0, attackTimeLeft: 0 };
    const eased = tickEffort(tired, 5, { grade: 0.08, draftReduction: 0, easing: true });
    expect(eased.legs).toBeCloseTo(0.3 + TUNING.effort.easeRecovery * 5, 12);
  });
});
