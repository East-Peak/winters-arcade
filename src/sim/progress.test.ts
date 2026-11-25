import { describe, expect, it } from 'vitest';
import { bust, newPenalty, speedCapFactor, tickPenalty } from './penalty';
import { centerlineProgress } from './progress';

describe('centerlineProgress', () => {
  it('is speed x dt on a straight', () => {
    expect(centerlineProgress(10, 2, 0, 3)).toBe(20);
  });
  it('is speed x dt on the centerline of any bend', () => {
    expect(centerlineProgress(10, 2, 0.05, 0)).toBe(20);
  });
  it('gains on the inside of a bend, loses on the outside', () => {
    expect(centerlineProgress(10, 1, -1 / 90, -3.5)).toBeGreaterThan(10);
    expect(centerlineProgress(10, 1, -1 / 90, 1)).toBeLessThan(10);
  });
  it('clamps the denominator to [0.8, 1.25] (max 25% gain)', () => {
    expect(centerlineProgress(10, 1, -0.5, -3.5)).toBeCloseTo(12.5, 12);
    expect(centerlineProgress(10, 1, -0.5, 3.5)).toBeCloseTo(8, 12);
  });
  it('the boundary of the clamp is exact', () => {
    expect(centerlineProgress(10, 1, 0.2 / 3.5, 3.5)).toBeCloseTo(12.5, 9);
  });
});

describe('spec invariant: a busted shortcut never beats the clean line', () => {
  const SPEED = 36;
  const ARC = 180;
  const KAPPA = -1 / 90; // left bend, radius 90 m
  const DT = 0.01;

  /** Time to cover the arc's centerline length while riding at lateral offset d. */
  function arcTime(d: number): number {
    let s = 0;
    let t = 0;
    while (s < ARC) {
      s += centerlineProgress(SPEED, DT, KAPPA, d);
      t += DT;
    }
    return t;
  }

  it('cutting saves under 2 s; a bust costs at least 6 s', () => {
    const saving = arcTime(1.0) - arcTime(-3.5);
    expect(saving).toBeGreaterThan(0);
    expect(saving).toBeLessThan(2);

    const busted = bust(newPenalty());
    let lostToHold = 0;
    let p = busted;
    for (let i = 0; i < 200; i++) {
      lostToHold += (1 - speedCapFactor(p)) * DT; // seconds of full-speed progress lost
      p = tickPenalty(p, DT);
    }
    const bustCost = busted.penaltySeconds + lostToHold;
    expect(bustCost).toBeGreaterThanOrEqual(6 - 1e-9);
    expect(bustCost).toBeGreaterThan(saving);
  });
});
