import { describe, expect, it } from 'vitest';
import { acceleration } from './dynamics';
import { freeSpeed } from './brain/pace';
import { GAME } from './config';
import { sitInDrive, parseEffortMode, effortSuffix } from './sitIn';
import { tickSitInEffort } from '../sim/sitInEffort';
import { newEffort } from '../sim';

const v = freeSpeed(1, 0, 0);
const base = {
  v,
  grade: 0,
  headwind: 0,
  draft: 0,
  capacity: 1,
  target: v,
  pushing: false,
  boosting: 1,
  braking: false,
};
const drive = (change = {}) => sitInDrive({ ...base, ...change });
const legs = (power: number) => tickSitInEffort({ ...newEffort(), legs: 0.5 }, 1, power, 1).legs;

describe('sit-in demand from the existing equation of motion', () => {
  it('is neutral alone at flat tempo and recovers in shelter', () => {
    expect(drive().power).toBeCloseTo(1, 10);
    expect(legs(drive().power)).toBeCloseTo(0.5, 10);
    expect(legs(drive({ draft: 0.7 }).power)).toBeGreaterThan(0.5);
    expect(acceleration(v, 0, drive({ draft: 0.7 }).power, 0.7)).toBeCloseTo(0, 10);
  });
  it('coasts downhill, recovers faster than draft, and drains uphill or into a headwind', () => {
    const downhill = drive({ grade: -0.12 });
    expect(downhill.power).toBe(0);
    expect(downhill.reason).toBe('coasting');
    expect(legs(downhill.power)).toBeGreaterThan(legs(drive({ draft: 0.7 }).power));
    expect(legs(drive({ grade: 0.08 }).power)).toBeLessThan(0.5);
    expect(legs(drive({ headwind: 8 }).power)).toBeLessThan(0.5);
  });
  it('push spends legs even in shelter; braking only cuts power, without a recovery bonus', () => {
    expect(drive({ pushing: true, draft: 0.8 }).power).toBeCloseTo(1 + GAME.push.bonus);
    expect(legs(drive({ pushing: true, draft: 0.8 }).power)).toBeLessThan(0.5);
    expect(drive({ braking: true }).power).toBe(0);
    expect(legs(drive({ braking: true }).power)).toBe(legs(drive({ grade: -0.12 }).power));
  });
  it('bounds tempo power and follows a wheel without setting speed', () => {
    expect(drive({ target: v + 10 }).power).toBeLessThan(drive({ pushing: true }).power);
    expect(drive({ target: v - 3 }).power).toBeLessThan(drive().power);
  });
  it('requires the exact URL switch and gives combined modes distinct stores', () => {
    for (const query of ['', 'effort=1', 'effort=true', 'effort=other'])
      expect(parseEffortMode(new URLSearchParams(query))).toBeUndefined();
    expect(parseEffortMode(new URLSearchParams('effort=sit-in'))).toBe('sit-in');
    expect(effortSuffix(undefined)).toBe('');
    expect(effortSuffix('sit-in')).toBe('.effort-sit-in');
  });
});
