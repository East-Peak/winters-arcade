import { describe, expect, it } from 'vitest';
import { pedalPoint, solveArm, solveLeg, type Point, type Vec3 } from './legIk';

const HIP: Point = [1.02, 0.22];
const BB: Point = [0.4, 0.02];
const THIGH = 0.4;
const SHIN = 0.4;
const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('pedalPoint', () => {
  it('is straight above the bracket at 0 and straight below at pi', () => {
    const top = pedalPoint(0, BB, 0.17);
    expect(top[0]).toBeCloseTo(0.57);
    expect(top[1]).toBeCloseTo(0.02);
    const bottom = pedalPoint(Math.PI, BB, 0.17);
    expect(bottom[0]).toBeCloseTo(0.23);
  });
  it('moves forward (toward -z) on the way down from the top', () => {
    expect(pedalPoint(Math.PI / 2, BB, 0.17)[1]).toBeLessThan(BB[1]);
  });
  it('stays one crank length from the bracket', () => {
    for (let a = 0; a < 6.3; a += 0.4) expect(dist(pedalPoint(a, BB, 0.17), BB)).toBeCloseTo(0.17);
  });
});

describe('solveLeg', () => {
  it('puts the ankle on the target when it is in reach', () => {
    for (let a = 0; a < 6.3; a += 0.3) {
      const target = pedalPoint(a, BB, 0.17);
      const leg = solveLeg(HIP, [target[0] + 0.07, target[1]], THIGH, SHIN);
      expect(dist(leg.ankle, [target[0] + 0.07, target[1]])).toBeLessThan(1e-6);
    }
  });
  it('keeps both segment lengths exactly', () => {
    for (let a = 0; a < 6.3; a += 0.3) {
      const t = pedalPoint(a, BB, 0.17);
      const leg = solveLeg(HIP, [t[0] + 0.07, t[1]], THIGH, SHIN);
      expect(dist(HIP, leg.knee)).toBeCloseTo(THIGH, 6);
      expect(dist(leg.knee, leg.ankle)).toBeCloseTo(SHIN, 6);
    }
  });
  it('bends the knee forward of the hip-to-ankle line, never backward', () => {
    for (let a = 0; a < 6.3; a += 0.3) {
      const t = pedalPoint(a, BB, 0.17);
      const leg = solveLeg(HIP, [t[0] + 0.07, t[1]], THIGH, SHIN);
      const along = (leg.knee[0] - HIP[0]) / (leg.ankle[0] - HIP[0]);
      const lineZ = HIP[1] + along * (leg.ankle[1] - HIP[1]);
      expect(leg.knee[1]).toBeLessThanOrEqual(lineZ + 1e-9);
    }
  });
  it('bends more at the top of the stroke than at the bottom', () => {
    const bend = (a: number): number => {
      const t = pedalPoint(a, BB, 0.17);
      const leg = solveLeg(HIP, [t[0] + 0.07, t[1]], THIGH, SHIN);
      return dist(HIP, leg.ankle);
    };
    expect(bend(0)).toBeLessThan(bend(Math.PI));
  });
  it('reaches as far as it can, straight, when the target is too far', () => {
    const leg = solveLeg(HIP, [0.0, 0.22], THIGH, SHIN);
    expect(dist(HIP, leg.ankle)).toBeLessThanOrEqual(THIGH + SHIN + 1e-9);
    expect(dist(HIP, leg.knee)).toBeCloseTo(THIGH, 6);
    expect(dist(leg.knee, leg.ankle)).toBeCloseTo(SHIN, 6);
  });
  it('never returns NaN when the target sits on the hip', () => {
    const leg = solveLeg(HIP, HIP, THIGH, SHIN);
    expect(Number.isFinite(leg.knee[0] + leg.knee[1] + leg.ankle[0] + leg.ankle[1])).toBe(true);
  });
});

describe('solveArm', () => {
  const shoulder: Vec3 = [0.2, 1.36, -0.2];
  const hand: Vec3 = [0.2, 1.0, -0.57];
  const len = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  it('keeps both bones their length and the hand on the grip', () => {
    const arm = solveArm(shoulder, hand, 0.3, 0.27, [0.5, -1, 0.3]);
    expect(len(shoulder, arm.elbow)).toBeCloseTo(0.3, 6);
    expect(len(arm.elbow, arm.hand)).toBeCloseTo(0.27, 6);
    expect(len(arm.hand, hand)).toBeLessThan(1e-6);
  });
  it('bends the elbow toward the hint (down and out)', () => {
    const arm = solveArm(shoulder, hand, 0.3, 0.27, [0.5, -1, 0.3]);
    const mid: Vec3 = [
      (shoulder[0] + hand[0]) / 2,
      (shoulder[1] + hand[1]) / 2,
      (shoulder[2] + hand[2]) / 2,
    ];
    expect(arm.elbow[1] - mid[1] + (arm.elbow[0] - mid[0]) * 0.5).toBeLessThan(0);
  });
  it('stretches straight toward a grip that is out of reach', () => {
    const arm = solveArm(shoulder, [0.2, 0.2, -0.2], 0.3, 0.27, [0, -1, 0]);
    expect(len(shoulder, arm.elbow)).toBeCloseTo(0.3, 6);
    expect(len(arm.elbow, arm.hand)).toBeCloseTo(0.27, 6);
  });
});
