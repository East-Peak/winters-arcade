import { describe, expect, it } from 'vitest';
import { GAME } from './config';
import { acceleration, cornerDrift, holdLaneSteer } from './dynamics';

/** Speed at which acceleration is zero for the given slope, by bisection. */
function cruise(grade: number, draft = 0): number {
  let lo = 1;
  let hi = 60;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (acceleration(mid, grade, 1, draft) > 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

describe('acceleration', () => {
  it('gives a slow climb, a quick flat and a fast descent', () => {
    expect(cruise(0.1)).toBeLessThan(cruise(0));
    expect(cruise(0)).toBeLessThan(cruise(-0.1));
    expect(cruise(0.1)).toBeGreaterThan(10);
    expect(cruise(-0.14)).toBeLessThan(GAME.dynamics.maxSpeed);
  });
  it('rewards the draft with speed, most on the flat', () => {
    expect(cruise(0, 0.3)).toBeGreaterThan(cruise(0) + 1);
    expect(cruise(0.1, 0.3)).toBeGreaterThan(cruise(0.1));
  });
  it('does not launch a stopped rider with infinite force', () => {
    expect(Number.isFinite(acceleration(0, 0, 1, 0))).toBe(true);
    expect(acceleration(0, 0, 1, 0)).toBeLessThan(6);
  });
});

describe('cornerDrift', () => {
  const right = 1 / 90;
  it('throws the rider to the outside of the bend', () => {
    expect(cornerDrift(32, right)).toBeLessThan(0);
    expect(cornerDrift(32, -right)).toBeGreaterThan(0);
  });
  it('leaves a climbing rider alone and bites at descending speed', () => {
    expect(cornerDrift(16, right)).toBeCloseTo(0, 12);
    expect(Math.abs(cornerDrift(32, right))).toBeGreaterThan(0.8);
  });
  it('can always be held with less than full steering lock on this course', () => {
    const tightest = 1 / 70;
    expect(Math.abs(holdLaneSteer(GAME.dynamics.maxSpeed, tightest))).toBeLessThan(1);
  });
  it('is exactly cancelled by the hold-lane steer', () => {
    const v = 30;
    expect(holdLaneSteer(v, right) * GAME.steering.speed + cornerDrift(v, right)).toBeCloseTo(
      0,
      12,
    );
  });
});
