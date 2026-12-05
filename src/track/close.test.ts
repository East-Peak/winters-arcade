import { describe, expect, it } from 'vitest';
import { closeLap, meetAtSeam, type OpenLap } from './close';
import { rideOut } from './integrate';

const STEP = 5;
const COUNT = 81; // 400 m

const lap = (over: Partial<OpenLap> = {}): OpenLap => ({
  step: STEP,
  startHeading: 0.4,
  // A gentle arc: a dead straight road has no way round that is the least.
  curvature: new Array<number>(COUNT).fill(0.009),
  grade: new Array<number>(COUNT).fill(0),
  maxCurvature: new Array<number>(COUNT).fill(1),
  free: new Array<number>(COUNT).fill(1),
  ...over,
});

const ends = (open: OpenLap, closed: { turn: number[]; rise: number[] }) => {
  const samples = rideOut({
    step: open.step,
    heading: open.startHeading,
    height: 10,
    curvature: open.curvature,
    grade: open.grade,
    turn: closed.turn,
    rise: closed.rise,
  });
  // What a rider feels is the road as given, whatever the picture turns and climbs by.
  samples.forEach((sample, i) => {
    expect(sample.grade).toBe(open.grade[i]);
    expect(sample.curvature).toBe(open.curvature[i]);
  });
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  return {
    gap: Math.hypot(last.x - first.x, last.z - first.z),
    rise: last.y - first.y,
    turn: last.heading - first.heading,
  };
};

describe('closing a lap', () => {
  it('bends an even arc into a circle: the least bending that brings it round', () => {
    const open = lap();
    const closed = closeLap(open);
    const { gap, turn } = ends(open, closed);
    expect(gap).toBeLessThan(1e-6);
    expect(turn).toBeCloseTo(2 * Math.PI, 9);
    for (const k of closed.turn) expect(k).toBeCloseTo((2 * Math.PI) / 400, 6);
  });

  it('keeps the way a lap already turns: a left-hand lap closes to the left', () => {
    const open = lap({ curvature: new Array<number>(COUNT).fill(-0.012) });
    const { gap, turn } = ends(open, closeLap(open));
    expect(gap).toBeLessThan(1e-6);
    expect(turn).toBeCloseTo(-2 * Math.PI, 9);
  });

  it('leaves a held stretch exactly as it was, and bends the rest', () => {
    const curvature = Array.from({ length: COUNT }, (_, i) => (i > 30 && i < 50 ? 0.02 : 0.001));
    const free = curvature.map((_, i) => (i >= 28 && i <= 52 ? 0 : 1));
    const open = lap({ curvature, free });
    const closed = closeLap(open);
    for (let i = 28; i <= 52; i++) expect(closed.turn[i]).toBe(curvature[i]);
    expect(ends(open, closed).gap).toBeLessThan(1e-6);
  });

  it('never bends past a cap, and still closes', () => {
    const cap = 0.02;
    const open = lap({
      curvature: new Array<number>(COUNT).fill(0.012),
      free: Array.from({ length: COUNT }, (_, i) => (i < 20 ? 0 : 1)),
      maxCurvature: new Array<number>(COUNT).fill(cap),
    });
    const closed = closeLap(open);
    expect(Math.max(...closed.turn.map(Math.abs))).toBe(cap);
    expect(ends(open, closed).gap).toBeLessThan(1e-6);
  });

  it('says so when the caps leave no way round', () => {
    const open = lap({ maxCurvature: new Array<number>(COUNT).fill(0.01) });
    expect(() => closeLap(open)).toThrow(/cannot be closed/);
  });

  it('brings the height back to where it began: the picture climbs by the same little over all the free road', () => {
    const grade = Array.from({ length: COUNT }, (_, i) => (i >= 40 && i <= 60 ? -0.1 : 0));
    const free = grade.map((_, i) => (i >= 38 && i <= 62 ? 0 : 1));
    const open = lap({ grade, free });
    const closed = closeLap(open);
    expect(ends(open, closed).rise).toBeCloseTo(0, 9);
    for (let i = 38; i <= 62; i++) expect(closed.rise[i]).toBe(grade[i]);
    const added = closed.rise.filter((_, i) => free[i] === 1);
    expect(Math.max(...added) - Math.min(...added)).toBeLessThan(1e-12);
    expect(added[0]).toBeGreaterThan(0);
  });

  it('says so when no road is free to take the height', () => {
    const open = lap({
      grade: new Array<number>(COUNT).fill(-0.01),
      free: Array.from({ length: COUNT }, (_, i) => (i === 40 ? 0 : 1)),
    });
    expect(() => closeLap(open)).not.toThrow();
    const held = lap({ grade: new Array<number>(COUNT).fill(-0.01) });
    expect(() =>
      closeLap({
        ...held,
        curvature: new Array<number>(COUNT).fill((2 * Math.PI) / 400),
        free: new Array<number>(COUNT).fill(0),
      }),
    ).toThrow(/height/);
  });

  it('does not touch a lap that already closes', () => {
    const round = lap({ curvature: new Array<number>(COUNT).fill((2 * Math.PI) / 400) });
    const closed = closeLap(round);
    closed.turn.forEach((k, i) => expect(k).toBeCloseTo(round.curvature[i]!, 12));
    expect(closed.rise).toEqual(round.grade);
  });
});

describe('the profile at the seam', () => {
  it('ends on the value it began with, easing in over the last samples and touching none before', () => {
    const values = Array.from({ length: 30 }, (_, i) => 1 + i);
    const met = meetAtSeam(values, 6);
    expect(met[29]).toBe(values[0]);
    expect(met.slice(0, 24)).toEqual(values.slice(0, 24));
    for (let i = 24; i < 29; i++) {
      expect(met[i]).toBeLessThan(values[i]!);
      expect(met[i]).toBeGreaterThan(met[i + 1]!);
    }
  });
});
