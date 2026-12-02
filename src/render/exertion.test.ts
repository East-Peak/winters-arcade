import { describe, expect, it } from 'vitest';
import { backAngle, exertionOfEffort, leanOf, smoothExertion, TAU_DOWN, TAU_UP } from './exertion';

const deg = (rad: number): number => (rad * 180) / Math.PI;

describe('the back angle by effort', () => {
  it('is 35 degrees above horizontal at 0, 21 at 0.5 and 15 at 1', () => {
    expect(backAngle(0)).toBeCloseTo(35, 6);
    expect(backAngle(0.5)).toBeCloseTo(21, 6);
    expect(backAngle(1)).toBeCloseTo(15, 6);
  });

  it('only ever goes down as effort goes up, and stays within 15 to 35', () => {
    let last = Infinity;
    for (let e = 0; e <= 1.0001; e += 0.02) {
      const a = backAngle(e);
      expect(a).toBeLessThanOrEqual(last + 1e-9);
      expect(a).toBeLessThanOrEqual(35 + 1e-9);
      expect(a).toBeGreaterThanOrEqual(15 - 1e-9);
      last = a;
    }
    expect(backAngle(-1)).toBe(35);
    expect(backAngle(2)).toBe(15);
  });

  it("turns that angle into a pitch from the scene's own (-0.95 rad) and a slide forward on the saddle", () => {
    const sceneBack = deg(Math.PI / 2 - 0.95);
    expect(sceneBack).toBeGreaterThan(35);
    expect(sceneBack).toBeLessThan(36);
    for (const e of [0, 0.5, 1]) {
      // The torso is turned to -0.95 + pitch: its back is 90 degrees minus that from vertical.
      expect(deg(Math.PI / 2 + (-0.95 + leanOf(e).pitch))).toBeCloseTo(backAngle(e), 6);
    }
    expect(leanOf(0).slide).toBe(0);
    expect(leanOf(1).slide).toBeGreaterThan(leanOf(0.5).slide);
    expect(leanOf(1).slide).toBeLessThan(0.06);
  });
});

describe('the effort the three body-language states stand for', () => {
  it('maps cruising, working and rivet to 0, 0.5 and 1', () => {
    expect(exertionOfEffort('cruising')).toBe(0);
    expect(exertionOfEffort('working')).toBe(0.5);
    expect(exertionOfEffort('rivet')).toBe(1);
  });
});

describe('the smoothing of the effort amount', () => {
  const run = (from: number, to: number, seconds: number, dt = 1 / 60): number => {
    let v = from;
    for (let t = 0; t < seconds - 1e-9; t += dt) v = smoothExertion(v, to, dt);
    return v;
  };

  it('starts leaning within 0.15 s of a push: over half way there, and well under a third before 0.05 s', () => {
    expect(run(0, 1, 0.15)).toBeGreaterThan(0.5);
    expect(run(0, 1, 0.05)).toBeLessThan(0.3);
    expect(run(0, 1, 0.05)).toBeGreaterThan(0.05);
  });

  it('is in over about 0.4 s (95%) and eases back over about 0.8 s (to 5%)', () => {
    expect(run(0, 1, 0.45)).toBeGreaterThan(0.94);
    expect(run(0, 1, 0.3)).toBeLessThan(0.9);
    expect(run(1, 0, 0.8)).toBeLessThan(0.06);
    expect(run(1, 0, 0.4)).toBeGreaterThan(0.2);
  });

  it('eases back slower than it comes in, and never overshoots', () => {
    expect(TAU_DOWN).toBeGreaterThan(TAU_UP);
    let v = 0;
    for (let i = 0; i < 120; i++) {
      const next = smoothExertion(v, 1, 1 / 60);
      expect(next).toBeGreaterThanOrEqual(v);
      expect(next).toBeLessThanOrEqual(1);
      v = next;
    }
  });

  it('gives the same answer whatever the frame rate, and none for no time', () => {
    expect(run(0, 1, 0.3, 1 / 30)).toBeCloseTo(run(0, 1, 0.3, 1 / 120), 3);
    expect(smoothExertion(0.4, 1, 0)).toBe(0.4);
  });
});
