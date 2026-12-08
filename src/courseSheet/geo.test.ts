import { describe, expect, it } from 'vitest';
import {
  bearingAt,
  bearingDeg,
  haversineM,
  joinRings,
  locateOnRoute,
  makePlane,
  makeRoute,
  offsetPoint,
  pointAt,
  pointInRings,
  sideOf,
  resampleRoute,
  samplePoints,
} from './geo';

// An invented straight road running due east along latitude 10 (about 111 m per 0.001 degree).
const east = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.01 },
  { lat: 10, lon: 20.02 },
]);

describe('distances and bearings', () => {
  it('measures 0.01 degrees of longitude at the equator-ish as about 1.1 km', () => {
    expect(haversineM({ lat: 0, lon: 0 }, { lat: 0, lon: 0.01 })).toBeCloseTo(1111.9, 0);
  });
  it('gives the compass bearing between two points', () => {
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(0);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: -1, lon: 0 })).toBeCloseTo(180);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: -1 })).toBeCloseTo(270);
  });
});

describe('the route as a line', () => {
  it('knows its length and finds a point at a distance', () => {
    expect(east.length).toBeGreaterThan(2150);
    const mid = pointAt(east, east.length / 2);
    expect(mid.lon).toBeCloseTo(20.01, 4);
    expect(pointAt(east, -5)).toEqual(east.pts[0]);
    expect(pointAt(east, 1e9)).toEqual(east.pts[2]);
  });
  it('resamples every step and keeps the end', () => {
    const r = resampleRoute(east, 500);
    expect(r.map((p) => p.s).slice(0, 3)).toEqual([0, 500, 1000]);
    expect(r[r.length - 1]?.s).toBeCloseTo(east.length, 3);
    expect(r).toHaveLength(6);
  });
  it('reads the heading from a window either side', () => {
    expect(bearingAt(east, 1000)).toBeCloseTo(90, 1);
  });
});

describe('sideways offsets', () => {
  it('puts the left of an eastbound road to the north', () => {
    const p = offsetPoint({ lat: 10, lon: 20 }, 90, 'left', 111.2);
    expect(p.lat).toBeCloseTo(10.001, 4);
    expect(p.lon).toBeCloseTo(20, 5);
    const q = offsetPoint({ lat: 10, lon: 20 }, 90, 'right', 111.2);
    expect(q.lat).toBeCloseTo(9.999, 4);
  });
});

describe('locating a point against the route', () => {
  const plane = makePlane(10, 20.01);
  it('reports distance, along-route metres and side', () => {
    const north = locateOnRoute(east, plane, { lat: 10.001, lon: 20.01 });
    expect(north.dist).toBeCloseTo(111, 0);
    expect(north.s).toBeCloseTo(east.length / 2, -1);
    expect(north.side).toBe('left');
    expect(locateOnRoute(east, plane, { lat: 9.999, lon: 20.01 }).side).toBe('right');
  });
});

describe('polygons', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ] as [number, number][];
  it('tests inside, with holes counting out', () => {
    const hole = [
      [4, 4],
      [6, 4],
      [6, 6],
      [4, 6],
      [4, 4],
    ] as [number, number][];
    expect(pointInRings([2, 2], [square])).toBe(true);
    expect(pointInRings([5, 5], [square, hole])).toBe(false);
    expect(pointInRings([20, 2], [square])).toBe(false);
  });
  it('joins loose ways into a closed ring', () => {
    const a: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    const b: [number, number][] = [
      [0, 10],
      [10, 10],
    ];
    const c: [number, number][] = [
      [0, 10],
      [0, 0],
    ];
    const rings = joinRings([a, b, c]);
    expect(rings).toHaveLength(1);
    expect(rings[0]?.[0]).toEqual(rings[0]?.[rings[0].length - 1]);
  });
});

describe('sample points', () => {
  it('carry their heading', () => {
    const pts = samplePoints(east, 1000);
    expect(pts[0]?.heading).toBeCloseTo(90, 1);
    expect(pts).toHaveLength(3);
  });
});

describe('side of the road', () => {
  it('reads left and right against the direction of travel', () => {
    // heading east (90 degrees): north is on the left, south on the right
    expect(sideOf(90, [0, 0], [0, 100])).toBe('left');
    expect(sideOf(90, [0, 0], [0, -100])).toBe('right');
    // heading north (0 degrees): west is on the left
    expect(sideOf(0, [0, 0], [-100, 0])).toBe('left');
  });
});
