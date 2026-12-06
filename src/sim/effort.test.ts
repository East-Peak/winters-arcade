import { describe, expect, it } from 'vitest';
import {
  attack,
  canAttack,
  canPush,
  drinkBottle,
  fatigueMultiplier,
  gainMatch,
  newEffort,
  powerMultiplier,
  tickEffort,
  type Effort,
} from './effort';
import { TUNING } from './tuning';

const T = TUNING.effort;
const flat = { grade: 0, draftReduction: 0 } as const;
const rider = (patch: Partial<Effort> = {}): Effort => ({ ...newEffort(), ...patch });

describe('boosts (matches)', () => {
  it('start with a handful and full Legs', () => {
    expect(newEffort()).toEqual({ legs: 1, matches: T.startMatches, attackTimeLeft: 0, stack: 0 });
  });

  it('burning one spends a match, costs no Legs and lights a boost', () => {
    const before = Object.freeze(rider({ legs: 0.6 }));
    const after = attack(before);
    expect(after.matches).toBe(T.startMatches - 1);
    expect(after.legs).toBe(0.6);
    expect(after.attackTimeLeft).toBe(T.attackDuration);
    expect(after.stack).toBe(1);
    expect(before.matches).toBe(T.startMatches);
  });

  it('cannot be burnt with none in hand', () => {
    const empty = rider({ matches: 0 });
    expect(canAttack(empty)).toBe(false);
    expect(attack(empty)).toBe(empty);
  });

  it('stack when burnt while one is alight, restarting the clock, up to the limit', () => {
    let e = rider({ matches: 5 });
    e = attack(e);
    e = tickEffort(e, 2, flat);
    expect(e.attackTimeLeft).toBeCloseTo(T.attackDuration - 2, 12);
    e = attack(e);
    expect(e.stack).toBe(2);
    expect(e.attackTimeLeft).toBe(T.attackDuration);
    e = attack(e);
    expect(e.stack).toBe(3);
    expect(canAttack(e)).toBe(false);
    expect(attack(e)).toBe(e);
    expect(e.matches).toBe(2);
  });

  it('give more power the more are stacked', () => {
    const one = attack(rider({ matches: 5 }));
    const two = attack(one);
    const three = attack(two);
    expect(powerMultiplier(one)).toBeCloseTo(T.attackPower, 12);
    expect(powerMultiplier(two)).toBeCloseTo(T.attackPower + T.stackPower, 12);
    expect(powerMultiplier(three)).toBeCloseTo(T.attackPower + 2 * T.stackPower, 12);
  });

  it('burn out together: the stack clears when the clock runs down', () => {
    let e = attack(attack(rider({ matches: 5 })));
    e = tickEffort(e, T.attackDuration, flat);
    expect(e.attackTimeLeft).toBe(0);
    expect(e.stack).toBe(0);
    expect(powerMultiplier(e)).toBe(1);
    expect(attack(e).stack).toBe(1);
  });

  it('never come back by themselves', () => {
    let e = rider({ matches: 1, legs: 0.5 });
    for (let i = 0; i < 600; i++)
      e = tickEffort(e, 0.1, { grade: -0.1, draftReduction: 0.3, easing: true });
    expect(e.matches).toBe(1);
  });

  it('are handed back one at a time, up to the most a rider can carry', () => {
    expect(gainMatch(rider({ matches: 0 })).matches).toBe(1);
    const full = rider({ matches: T.maxMatches });
    expect(gainMatch(full)).toBe(full);
  });

  it('end after exactly 240 ticks at dt = 1/60', () => {
    let e = attack(newEffort());
    let ticks = 0;
    while (e.attackTimeLeft > 0) {
      e = tickEffort(e, 1 / 60, flat);
      ticks++;
    }
    expect(ticks).toBe(Math.round(T.attackDuration * 60));
  });
});

describe('Legs', () => {
  it('are spent by pushing on, and by nothing else on the flat', () => {
    const start = rider({ legs: 0.6 });
    expect(tickEffort(start, 5, { ...flat, pushing: true }).legs).toBeCloseTo(
      0.6 - T.pushDrain * 5,
      12,
    );
    expect(tickEffort(start, 5, flat).legs).toBeGreaterThan(0.6);
  });

  it('cost less to push with in the wheels', () => {
    const start = rider({ legs: 0.6 });
    const wind = tickEffort(start, 5, { ...flat, pushing: true }).legs;
    const wheels = tickEffort(start, 5, {
      grade: 0,
      draftReduction: TUNING.draft.maxReduction,
      pushing: true,
    }).legs;
    expect(0.6 - wheels).toBeCloseTo((0.6 - wind) * (1 - T.pushDraftSaving), 12);
  });

  it('come back by themselves when riding along, faster in a draft', () => {
    const tired = rider({ legs: 0.4 });
    const alone = tickEffort(tired, 10, flat).legs;
    const sheltered = tickEffort(tired, 10, {
      grade: 0,
      draftReduction: TUNING.draft.maxReduction,
    }).legs;
    expect(alone).toBeCloseTo(0.4 + T.cruiseRecovery * 10, 12);
    expect(sheltered).toBeGreaterThan(alone);
  });

  it('come back faster on a descent, and fastest when easing off', () => {
    const tired = rider({ legs: 0.4 });
    const cruising = tickEffort(tired, 5, flat).legs;
    const descending = tickEffort(tired, 5, { grade: -0.08, draftReduction: 0 }).legs;
    const easing = tickEffort(tired, 5, { grade: 0.08, draftReduction: 0, easing: true }).legs;
    expect(descending).toBeCloseTo(0.4 + T.recoveryRate * 5, 12);
    expect(easing).toBeCloseTo(0.4 + T.easeRecovery * 5, 12);
    expect(easing).toBeGreaterThan(descending);
    expect(descending).toBeGreaterThan(cruising);
  });

  it('recover on descents steeper than -3%, not at exactly -3%', () => {
    const tired = rider({ legs: 0.4 });
    expect(tickEffort(tired, 10, { grade: -0.0301, draftReduction: 0 }).legs).toBeCloseTo(
      0.4 + T.recoveryRate * 10,
      12,
    );
    expect(tickEffort(tired, 10, { grade: -0.03, draftReduction: 0 }).legs).toBeCloseTo(
      0.4 + T.cruiseRecovery * 10,
      12,
    );
  });

  it('still cost a little on a steep ramp in the wind, and shelter eases it', () => {
    const start = rider({ legs: 0.5 });
    const steep = 0.14;
    const wind = tickEffort(start, 10, { grade: steep, draftReduction: 0 }).legs;
    const wheels = tickEffort(start, 10, {
      grade: steep,
      draftReduction: TUNING.draft.maxReduction,
    }).legs;
    expect(wind).toBeLessThan(0.5);
    expect(wheels).toBeGreaterThan(wind);
  });

  it('cost more to push with uphill', () => {
    const start = rider({ legs: 0.6 });
    const up = tickEffort(start, 5, { grade: 0.1, draftReduction: 0, pushing: true }).legs;
    const level = tickEffort(start, 5, { ...flat, pushing: true }).legs;
    expect(up).toBeLessThan(level);
  });

  it('run out: nothing left to push with near empty', () => {
    expect(canPush(rider({ legs: 0.5 }))).toBe(true);
    expect(canPush(rider({ legs: T.pushFloor }))).toBe(false);
    expect(canPush(rider({ legs: 0 }))).toBe(false);
  });

  it('stay within 0 and 1', () => {
    expect(tickEffort(rider({ legs: 0.01 }), 10, { ...flat, pushing: true }).legs).toBe(0);
    expect(tickEffort(rider({ legs: 0.99 }), 10, { ...flat, easing: true }).legs).toBe(1);
  });

  it('are topped up by a bottle, capped at full', () => {
    expect(drinkBottle(rider({ legs: 0.4 })).legs).toBeCloseTo(0.4 + T.bottleLegs, 12);
    expect(drinkBottle(rider({ legs: 0.9 })).legs).toBe(1);
  });

  it('sap power only when nearly empty: full above the threshold, the floor at zero', () => {
    expect(powerMultiplier(rider({ legs: T.fatigueThreshold }))).toBe(1);
    expect(powerMultiplier(rider({ legs: 0 }))).toBeCloseTo(T.fatigueFloor, 12);
    expect(powerMultiplier(rider({ legs: T.fatigueThreshold / 2 }))).toBeCloseTo(
      (1 + T.fatigueFloor) / 2,
      12,
    );
    expect(powerMultiplier(attack(rider({ legs: 0 })))).toBeCloseTo(
      T.attackPower * T.fatigueFloor,
      12,
    );
  });
});

describe('robustness', () => {
  it('does not mutate its input', () => {
    const e = Object.freeze(attack(newEffort()));
    tickEffort(e, 1, { ...flat, pushing: true });
    expect(e.attackTimeLeft).toBe(T.attackDuration);
  });

  it('ignores non-finite or non-positive dt', () => {
    const e = attack(newEffort());
    for (const dt of [0, -1, NaN, Infinity]) expect(tickEffort(e, dt, flat)).toBe(e);
  });

  it('an over-range draft cannot turn pushing into a gain', () => {
    const start = rider({ legs: 0.5 });
    expect(tickEffort(start, 1, { grade: 0, draftReduction: 5, pushing: true }).legs).toBeLessThan(
      0.5,
    );
  });
});

describe('boosts lit with a duration scale (launch pads)', () => {
  it('last the base duration times the scale, and scale 1 is the plain boost', () => {
    const plain = attack(rider());
    expect(attack(rider(), T, 1)).toEqual(plain);
    expect(attack(rider(), T, 1.5).attackTimeLeft).toBe(T.attackDuration * 1.5);
    // Power is untouched: the scale changes how long, not how hard.
    expect(powerMultiplier(attack(rider(), T, 1.5))).toBe(powerMultiplier(plain));
  });

  it('never multiply what remains, and never shorten a longer timer', () => {
    let e = attack(rider({ matches: 5 }), T, 1.5);
    e = tickEffort(e, 1, flat);
    const left = e.attackTimeLeft;
    expect(left).toBeCloseTo(T.attackDuration * 1.5 - 1, 12);
    // An off-pad boost on a long timer leaves it as it is (the stack still grows).
    const off = attack(e, T, 1);
    expect(off.attackTimeLeft).toBe(left);
    expect(off.stack).toBe(2);
    // A pad boost on a short timer raises it to the scaled base, not to remaining x scale.
    const short = tickEffort(attack(rider({ matches: 5 })), 3, flat);
    expect(short.attackTimeLeft).toBeCloseTo(1, 12);
    expect(attack(short, T, 1.5).attackTimeLeft).toBe(T.attackDuration * 1.5);
  });

  it('with scale 1 set the timer to the base duration, as before', () => {
    let e = attack(rider({ matches: 5 }));
    e = tickEffort(e, 2, flat);
    expect(attack(e).attackTimeLeft).toBe(T.attackDuration);
  });
});

describe('the fatigue part of the power multiplier', () => {
  it('is what the power multiplier is when nothing is burning, and one with full Legs', () => {
    for (const legs of [1, 0.9, 0.5, 0.2, 0]) {
      const e = { ...newEffort(3), legs };
      expect(fatigueMultiplier(e)).toBe(powerMultiplier(e));
    }
    expect(fatigueMultiplier(newEffort(3))).toBe(1);
  });

  it('ignores a boost that is burning (that is the boost’s part)', () => {
    const burning = { ...newEffort(3), legs: 0.5, attackTimeLeft: 2, stack: 2 };
    expect(fatigueMultiplier(burning)).toBe(fatigueMultiplier({ ...burning, attackTimeLeft: 0 }));
    expect(powerMultiplier(burning)).toBeGreaterThan(fatigueMultiplier(burning));
  });
});

describe('endurance', () => {
  const climbing = { grade: 0.2, draftReduction: 0 } as const;

  it('leaves the Legs exactly as they were at 1, or when not given', () => {
    const a = tickEffort(rider({ legs: 0.5 }), 1, climbing);
    expect(tickEffort(rider({ legs: 0.5 }), 1, { ...climbing, endurance: 1 })).toEqual(a);
  });

  it('slows the drain of a rider with more of it, and speeds the drain of one with less', () => {
    const plain = tickEffort(rider({ legs: 0.5 }), 1, climbing).legs;
    expect(
      tickEffort(rider({ legs: 0.5 }), 1, { ...climbing, endurance: 1.1 }).legs,
    ).toBeGreaterThan(plain);
    expect(tickEffort(rider({ legs: 0.5 }), 1, { ...climbing, endurance: 0.9 }).legs).toBeLessThan(
      plain,
    );
  });

  it('does not touch recovery', () => {
    const tired = rider({ legs: 0.5 });
    const plain = tickEffort(tired, 1, flat).legs;
    expect(tickEffort(tired, 1, { ...flat, endurance: 1.1 }).legs).toBe(plain);
  });
});
