import { describe, expect, it } from 'vitest';
import type { CoursePoint } from '../track/types';
import { courseRoad } from '../track/courses';
import { courseRing, ringGrade, type CourseRing } from './courseRing';
import { ringFor } from './ringFor';

const degreeM = (Math.PI / 180) * 6371008.8;
const square: CoursePoint[] = [
  { lat: 0, lon: 0, m: 0, ele: 20 },
  { lat: 0, lon: 100 / degreeM, m: 100, ele: 30 },
  { lat: -100 / degreeM, lon: 100 / degreeM, m: 200, ele: 40 },
  { lat: -100 / degreeM, lon: 0, m: 300, ele: 30 },
  { lat: 0, lon: 0, m: 400, ele: 20 },
];

describe('courseRing', () => {
  it('centers and scales a square, with east right and south down', () => {
    const ring = courseRing(square, { points: 4, smoothM: 0 });
    expect(ring.lapM).toBe(400);
    expect(ring.climbM).toBe(20);
    expect(ring.points).toEqual([
      [-70.7, -70.7, 0],
      [70.7, -70.7, 10],
      [70.7, 70.7, 20],
      [-70.7, 70.7, 10],
    ]);
  });

  it('samples equal road distances, including the closing edge, without repeating the start', () => {
    const ring = courseRing(square.slice(0, -1), { points: 8, smoothM: 0 });
    expect(ring.lapM).toBeCloseTo(400, 5);
    expect(ring.points).toHaveLength(8);
    for (let i = 0; i < 8; i++) {
      const a = ring.points[i]!;
      const b = ring.points[(i + 1) % 8]!;
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(70.7, 1);
    }
    expect(ring.points[7]).not.toEqual(ring.points[0]);
  });

  it('uses meters above the low point, without normalizing heights', () => {
    const taller = square.map((p) => ({ ...p, ele: 100 + 3 * p.ele }));
    expect(courseRing(taller, { points: 4, smoothM: 0 }).points.map((p) => p[2])).toEqual([
      0, 30, 60, 30,
    ]);
  });

  it('smooths horizontal and vertical jitter on a noisy straight stretch', () => {
    const road = Array.from({ length: 101 }, (_, i) => ({
      lat: (i % 2 ? 2 : -2) / degreeM,
      lon: (i * 10) / degreeM,
      m: i * 10,
      ele: i % 2 ? 12 : 8,
    }));
    const raw = courseRing(road, { points: 200, smoothM: 0 });
    const smooth = courseRing(road, { points: 200, smoothM: 40 });
    const variation = (ring: CourseRing, axis: 1 | 2) =>
      ring.points
        .slice(10, 80)
        .reduce((sum, p, i) => sum + Math.abs(p[axis] - ring.points[i + 9]![axis]), 0);
    expect(variation(smooth, 1)).toBeLessThan(variation(raw, 1) / 5);
    expect(variation(smooth, 2)).toBeLessThan(variation(raw, 2) / 5);
  });

  it('smooths circularly across the start, independent of input point density', () => {
    const extra = { lat: 0, lon: 10 / degreeM, m: 10, ele: 21 };
    expect(courseRing([square[0]!, extra, ...square.slice(1)], { smoothM: 40 })).toEqual(
      courseRing(square, { smoothM: 40 }),
    );
    const ring = courseRing(square, { points: 8, smoothM: 40 });
    expect(ring.points[0]![2]).toBe(0);
    expect(ring.climbM).toBeCloseTo(18);
  });

  it('does not mutate its input and handles flat, stationary geometry', () => {
    const road = square.map((p) => Object.freeze({ ...p, lat: 0, lon: 0, ele: 5 }));
    expect(courseRing(Object.freeze(road)).points.every((p) => p.every((v) => v === 0))).toBe(true);
  });

  it('rejects invalid roads and options', () => {
    for (const road of [[], square.slice(0, 1), [square[1]!, square[0]!]]) {
      expect(() => courseRing(road)).toThrow(RangeError);
    }
    for (const points of [0, 2, 3.5, NaN])
      expect(() => courseRing(square, { points })).toThrow(RangeError);
    for (const smoothM of [-1, Infinity])
      expect(() => courseRing(square, { smoothM })).toThrow(RangeError);
  });
});

describe('ringGrade', () => {
  const ring: CourseRing = {
    lapM: 1200,
    climbM: 50,
    points: Array.from({ length: 12 }, (_, i) => [0, 0, i * 10]),
  };
  it('uses three neighbors each way and real meters, including across the seam', () => {
    expect(ringGrade(ring, 5)).toBeCloseTo(0.1);
    expect(ringGrade(ring, 0)).toBeCloseTo(-0.1);
    expect(ringGrade(ring, 12)).toBe(ringGrade(ring, 0));
    expect(ringGrade(ring, -12)).toBe(ringGrade(ring, 0));
  });
  it('uses fewer neighbors for small rings', () => {
    expect(ringGrade(courseRing(square, { points: 4, smoothM: 0 }), 1)).toBeCloseTo(0.1);
  });
});

it.each(['winters', 'berkeley'] as const)('ringFor(%s) preserves the real height range', (id) => {
  const road = courseRoad(id);
  const elevations = road.map((p) => p.ele);
  const ring = ringFor(id);
  expect(ring.points).toHaveLength(240);
  expect(Math.abs(ring.climbM - (Math.max(...elevations) - Math.min(...elevations)))).toBeLessThan(
    5,
  );
  expect(Math.min(...ring.points.map((p) => p[2]))).toBe(0);
  expect(Math.max(...ring.points.map((p) => Math.hypot(p[0], p[1])))).toBeCloseTo(100, 0);
});

it.each(['point-to-point', 'out-and-back'] as const)(
  'does not wrap grade across %s endpoints',
  (shape) => {
    const open: CourseRing = {
      shape,
      lapM: 1000,
      climbM: 100,
      points: Array.from({ length: 11 }, (_, i) => [i, 0, i * 10]),
    };
    expect(ringGrade(open, 0)).toBeCloseTo(0.1);
    expect(ringGrade(open, 10)).toBeCloseTo(0.1);
  },
);

it('uses outbound distance for grades on a routed out-and-back ring', () => {
  const ring: CourseRing = {
    shape: 'out-and-back',
    source: 'route',
    lapM: 2000,
    climbM: 100,
    points: Array.from({ length: 11 }, (_, i) => [i, 0, i * 10]),
  };
  for (const i of [0, 5, 10]) expect(ringGrade(ring, i)).toBeCloseTo(0.1);
});
