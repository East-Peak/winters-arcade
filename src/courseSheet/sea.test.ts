import { describe, expect, it } from 'vitest';
import { makePlane, makeRoute, resampleRoute } from './geo';
import type { ReducedElement } from './overpass';
import { buildSea, SEA_NEAR_M, SEA_RANGE_M, seaQuery } from './sea';

// Invented road due east along latitude 10, about 11 km long; 0.001 degrees of latitude is 111 m.
const route = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.1 },
]);
const plane = makePlane(10, 20.05);

const coast = (id: number, pts: [number, number][], tags = { natural: 'coastline' }) =>
  ({ type: 'way', id, tags, geom: pts }) as ReducedElement;
const shore = (lat: number, lon0: number, lon1: number, id = 1): ReducedElement =>
  coast(id, [
    [lat, lon0],
    [lat, lon1],
  ]);

describe('the query', () => {
  it('asks for coastline ways within five kilometers of the line', () => {
    const q = seaQuery('1,2,3,4');
    expect(q).toContain('way["natural"="coastline"](around:5000,1,2,3,4)');
    expect(q).toContain('out tags geom');
    expect(SEA_RANGE_M).toBe(5000);
    expect(SEA_NEAR_M).toBe(3000);
  });
});

describe('the sea near the route', () => {
  it('is null when there is no coastline, and no per-point distances', () => {
    expect(buildSea(route, plane, [], 500)).toEqual({ sea: null, seaM: null });
  });
  it('is null when the coast is beyond five kilometers', () => {
    expect(buildSea(route, plane, [shore(10.06, 19.9, 20.2)], 500).sea).toBeNull();
  });
  it('ignores ways that are not the coastline', () => {
    const lake = coast(
      2,
      [
        [10.005, 20],
        [10.005, 20.1],
      ],
      { natural: 'water' } as never,
    );
    expect(buildSea(route, plane, [lake], 500).sea).toBeNull();
  });
  it('gives the nearest distance, where, and the side of the road', () => {
    const south = buildSea(route, plane, [shore(9.99, 19.9, 20.2)], 500).sea;
    expect(south?.nearestM).toBeGreaterThan(1090);
    expect(south?.nearestM).toBeLessThan(1120);
    expect(south?.side).toBe('right');
    expect(south?.spans).toEqual([[0, expect.any(Number)]]);
    const north = buildSea(route, plane, [shore(10.02, 19.9, 20.2)], 500).sea;
    expect(north?.side).toBe('left');
    expect(north?.nearestM).toBeGreaterThan(2200);
  });
  it('keeps separate passes apart', () => {
    // Two short bits of shore, a long way apart along a road that is nearer the sea at both ends.
    const sea = buildSea(
      route,
      plane,
      [shore(9.99, 20, 20.0001, 1), shore(9.99, 20.1, 20.1001, 2)],
      500,
    ).sea;
    expect(sea?.spans).toHaveLength(2);
    const [a, b] = sea?.spans ?? [];
    expect(a?.[0]).toBe(0);
    expect(a?.[1]).toBeGreaterThan(2000);
    expect(a?.[1]).toBeLessThan(3000);
    expect(b?.[0]).toBeGreaterThan(8000);
    expect(b?.[1]).toBeGreaterThan(10900);
  });
  it('keeps a nearest point that is out of the three kilometer band with no span', () => {
    const sea = buildSea(route, plane, [shore(10.035, 19.9, 20.2)], 500).sea;
    expect(sea?.nearestM).toBeGreaterThan(3800);
    expect(sea?.spans).toEqual([]);
  });
  it('gives each route point its distance, or null beyond five kilometers', () => {
    const { seaM } = buildSea(route, plane, [shore(9.99, 20, 20.0001)], 500);
    expect(seaM?.[0]).toBeGreaterThan(1090);
    expect(seaM?.[0]).toBeLessThan(1120);
    // the last point, 10.9 km east of the bit of shore, is out of range
    expect(seaM?.[seaM.length - 1]).toBeNull();
    expect(seaM).toHaveLength(resampleRoute(route, 500).length);
  });
});
