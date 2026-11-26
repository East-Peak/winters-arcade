import { describe, expect, it } from 'vitest';
import { loopTrack } from '../test/loopCourse';
import { sampleAt, sectorAt } from './query';
import { loadSliceTrack } from './slice';

describe('sampleAt over laps', () => {
  const two = loopTrack(2);

  it('continues across the seam: the first metre of lap two is the metre after the last of lap one', () => {
    const before = sampleAt(two, 400 - 1e-6);
    const after = sampleAt(two, 400);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(1e-3);
    expect(Math.abs(after.y - before.y)).toBeLessThan(1e-3);
    expect(Math.abs(after.heading - before.heading)).toBeLessThan(1e-3);
    expect(Math.abs(after.curvature - before.curvature)).toBeLessThan(1e-9);
    expect(Math.abs(after.grade - before.grade)).toBeLessThan(1e-3);
  });

  it('puts lap two on the same road as lap one, a whole turn further round', () => {
    const one = sampleAt(two, 123);
    const again = sampleAt(two, 523);
    expect(again.x).toBeCloseTo(one.x, 9);
    expect(again.y).toBeCloseTo(one.y, 9);
    expect(again.heading - one.heading).toBeCloseTo(2 * Math.PI, 9);
  });

  it('runs on past the last lap exactly as a one-lap track runs past its end: clamped', () => {
    const end = sampleAt(two, 800);
    expect(sampleAt(two, 900)).toEqual(end);
    expect(sampleAt(two, 1e9)).toEqual(end);
    expect(sampleAt(two, -5)).toEqual(sampleAt(two, 0));
  });

  it('finds the sector by lap position', () => {
    expect(sectorAt(two, 100).name).toBe('flat');
    expect(sectorAt(two, 500).name).toBe('flat');
    expect(sectorAt(two, 700).name).toBe('rolling');
    expect(sectorAt(two, 5000).name).toBe('rolling');
  });

  it('clamps a one-lap track at both ends, as it always has', () => {
    const slice = loadSliceTrack();
    expect(sampleAt(slice, 2000)).toEqual(sampleAt(slice, 2500));
    expect(sampleAt(slice, 1999.5).s).toBe(1999.5);
    expect(sampleAt(slice, -1).s).toBe(0);
  });
});
