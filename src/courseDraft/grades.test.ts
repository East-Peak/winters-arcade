import { describe, expect, it } from 'vitest';
import { steepestUphill, windows } from './grades';
import type { RoadFile } from './types';

/** Points 100 m apart; `rises` is the metres gained over each step. */
const roadOf = (rises: readonly number[]): RoadFile => {
  let ele = 100;
  const points = [{ lat: 37, lon: -122, m: 0, ele }];
  rises.forEach((r, i) => {
    ele += r;
    points.push({ lat: 37, lon: -122 + (i + 1) * 0.001, m: (i + 1) * 100, ele });
  });
  return { length_m: rises.length * 100, step_m: 100, points };
};

describe('windows', () => {
  it('gives the uphill grade over each 300 m that starts at a road point', () => {
    const w = windows(roadOf([6, 6, 6, 0, 0, 0]));
    expect(w).toHaveLength(4);
    expect(w[0]).toEqual({ m: 0, grade: 0.06 });
    expect(w[3]?.grade).toBe(0);
  });
});

describe('steepestUphill', () => {
  const road = roadOf([0, 0, 0, 9, 9, 9, 3, 3, 3, 0, 0, 0]);

  it('is the steepest 300 m that lies wholly inside the range', () => {
    expect(steepestUphill(road, 0, 1200)).toBeCloseTo(0.09, 9);
    expect(steepestUphill(road, 600, 1200)).toBeCloseTo(0.03, 9);
  });

  it('is zero where no whole 300 m fits, or the road only descends', () => {
    expect(steepestUphill(road, 0, 250)).toBe(0);
    expect(steepestUphill(roadOf([-5, -5, -5, -5]), 0, 400)).toBe(0);
  });
});

// A short elevation spike must be averaged across the full distance.
it.each([5, 40, 100])('uses 300 meters at %i meter sampling', (step) => {
  const points = Array.from({ length: Math.floor(600 / step) + 1 }, (_, i) => ({
    lat: 0,
    lon: 0,
    m: i * step,
    ele: Math.min(i * step, 100) * 0.18,
  }));
  const road = { length_m: 600, step_m: step, points };
  expect(windows(road)[0]).toEqual({ m: 0, grade: 0.06 });
  expect(steepestUphill(road, 0, 299)).toBe(0);
  expect(steepestUphill(road, 0, 300)).toBe(0.06);
  expect(windows(road).every((w) => w.m + 300 <= points.at(-1)!.m)).toBe(true);
});

it('interpolates the endpoint using actual uneven point distances', () => {
  const points = [
    [0, 0],
    [80, 8],
    [250, 25],
    [350, 45],
    [410, 45],
  ].map(([m, ele]) => ({ lat: 0, lon: 0, m: m!, ele: ele! }));
  expect(windows({ length_m: 410, step_m: 5, points })).toEqual([
    { m: 0, grade: 35 / 300 },
    { m: 80, grade: 37 / 300 },
  ]);
});
