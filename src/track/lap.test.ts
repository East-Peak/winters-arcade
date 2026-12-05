import { describe, expect, it } from 'vitest';
import { loopTrack } from '../test/loopCourse';
import { onFinalLap, lapPosition, realHeadingAt, sampleAt, sectorAt } from './query';
import { loadTrack } from './courses';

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
    const slice = loadTrack('slice');
    expect(sampleAt(slice, 2000)).toEqual(sampleAt(slice, 2500));
    expect(sampleAt(slice, 1999.5).s).toBe(1999.5);
    expect(sampleAt(slice, -1).s).toBe(0);
  });
});

describe('past the end of a circuit', () => {
  const circuit = loadTrack('winters');
  const end = sampleAt(circuit, 6000 - 1e-9);

  it('riders who cross the line are drawn riding on round the lap', () => {
    const on = sampleAt(circuit, 6050);
    const first = sampleAt(circuit, 50);
    expect(on.x).toBeCloseTo(first.x, 9);
    expect(on.y).toBeCloseTo(first.y, 9);
    expect(on.z).toBeCloseTo(first.z, 9);
    expect(on.heading - first.heading).toBeCloseTo(2 * Math.PI, 9);
    expect(on.s).toBe(50);
  });

  it('the road is still felt as it was at the line: nobody is racing there', () => {
    const on = sampleAt(circuit, 6050);
    expect(on.grade).toBeCloseTo(end.grade, 9);
    expect(on.curvature).toBeCloseTo(end.curvature, 9);
    expect(lapPosition(circuit, 6050)).toBe(6000);
    expect(sectorAt(circuit, 6050).name).toBe('putah-creek');
    expect(realHeadingAt(circuit, 6050)).toBe(realHeadingAt(circuit, 6000));
  });

  it('has no step at the end of the lap, and goes round as often as it is asked', () => {
    const before = sampleAt(circuit, 6000 - 1e-6);
    const after = sampleAt(circuit, 6000 + 1e-6);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(1e-4);
    expect(Math.abs(after.heading - before.heading)).toBeLessThan(1e-4);
    expect(sampleAt(circuit, 3 * 6000 + 120).s).toBeCloseTo(120, 9);
    expect(sampleAt(circuit, 2 * 6000 + 120).heading - sampleAt(circuit, 120).heading).toBeCloseTo(
      4 * Math.PI,
      9,
    );
  });

  it('is the same road on every lap of a race of several, felt and drawn', () => {
    const three = loadTrack('winters', 3);
    const again = sampleAt(three, 2 * 6000 + 3210);
    const once = sampleAt(three, 3210);
    expect(again.grade).toBe(once.grade);
    expect(again.curvature).toBe(once.curvature);
    expect(again.x).toBeCloseTo(once.x, 9);
  });
});

describe('the final lap', () => {
  it('is the whole race when there is one lap, and only the last of several', () => {
    const one = loadTrack('winters');
    const three = loadTrack('winters', 3);
    expect(onFinalLap(one, 0)).toBe(true);
    expect(onFinalLap(one, 7000)).toBe(true);
    expect(onFinalLap(three, 0)).toBe(false);
    expect(onFinalLap(three, 11999)).toBe(false);
    expect(onFinalLap(three, 12000)).toBe(true);
    expect(onFinalLap(three, 19000)).toBe(true);
  });
});
