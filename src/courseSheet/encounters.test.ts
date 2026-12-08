import { describe, expect, it } from 'vitest';
import { makePlane, makeRoute, type XY } from './geo';
import { pointEncounters, shapeEncounters } from './encounters';

// An invented U: east along latitude 10 for 2.2 km, north 330 m, then back west along latitude 10.003.
const route = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.02 },
  { lat: 10.003, lon: 20.02 },
  { lat: 10.003, lon: 20 },
]);
const plane = makePlane(10.0015, 20.01);
const ctx = { route, plane };
const xy = (lat: number, lon: number): XY => plane.xy(lat, lon);

describe('a point passed twice', () => {
  it('has one encounter per pass, each with its own distance, side and place along', () => {
    const e = pointEncounters(ctx, { lat: 10.0005, lon: 20.01 }, 300);
    expect(e).toHaveLength(2);
    expect(e[0]!.s).toBeGreaterThan(1000);
    expect(e[0]!.s).toBeLessThan(1200);
    expect(e[1]!.s).toBeGreaterThan(3500);
    expect(e[0]!.dist).toBeCloseTo(55, -1);
    expect(e[1]!.dist).toBeCloseTo(277, -1);
    expect(e[0]!.side).toBe('left');
    expect(e[1]!.side).toBe('left');
    expect(e[0]!.exitS).toBeNull();
  });
  it('drops an encounter beyond reach and keeps the one within', () => {
    const e = pointEncounters(ctx, { lat: 10.0005, lon: 20.01 }, 100);
    expect(e).toHaveLength(1);
    expect(e[0]!.s).toBeLessThan(1500);
  });
  it('is one encounter for a point beside a single straight pass', () => {
    const straight = makeRoute([
      { lat: 10, lon: 20 },
      { lat: 10, lon: 20.05 },
    ]);
    const e = pointEncounters(
      { route: straight, plane: makePlane(10, 20.025) },
      { lat: 10.0004, lon: 20.02 },
      300,
    );
    expect(e).toHaveLength(1);
  });
});

describe('a shape passed twice', () => {
  const lake: XY[] = [
    xy(10.0012, 20.008),
    xy(10.0012, 20.012),
    xy(10.0018, 20.012),
    xy(10.0018, 20.008),
    xy(10.0012, 20.008),
  ];
  it('has one encounter per pass, nearest approach for each', () => {
    const e = shapeEncounters(ctx, [], [lake], 400);
    expect(e).toHaveLength(2);
    expect(e[0]!.s).toBeLessThan(e[1]!.s);
    expect(e[0]!.dist).toBeCloseTo(133, -1);
    expect(e[1]!.dist).toBeCloseTo(133, -1);
    expect(e[0]!.side).toBe('left');
    expect(e[1]!.side).toBe('left');
  });
  it('keeps a long shore the road follows as one encounter', () => {
    const shore: XY[] = [xy(10.0008, 19.9995), xy(10.0008, 20.0195)];
    expect(shapeEncounters(ctx, [shore], [], 300)).toHaveLength(1);
  });
});

describe('an area the road runs into', () => {
  it('has an entry and an exit for each separate crossing', () => {
    // a field that straddles both passes, but only its west and east ends cover the road lines
    const field: XY[] = [
      xy(9.9995, 20.002),
      xy(9.9995, 20.006),
      xy(10.0035, 20.006),
      xy(10.0035, 20.002),
      xy(9.9995, 20.002),
    ];
    const field2: XY[] = [
      xy(9.9995, 20.014),
      xy(9.9995, 20.018),
      xy(10.0035, 20.018),
      xy(10.0035, 20.014),
      xy(9.9995, 20.014),
    ];
    const e = shapeEncounters(ctx, [], [field, field2], 300);
    const on = e.filter((x) => x.side === 'on route');
    expect(on.length).toBeGreaterThanOrEqual(3);
    for (const x of on) {
      expect(x.dist).toBe(0);
      expect(x.exitS).toBeGreaterThan(x.s);
    }
  });
});
