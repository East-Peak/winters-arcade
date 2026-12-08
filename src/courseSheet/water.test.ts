import { describe, expect, it } from 'vitest';
import { makePlane, makeRoute } from './geo';
import type { ReducedElement } from './overpass';
import { buildWater, waterQuery } from './water';

// Invented road due east along latitude 10; 0.001 degrees is about 111 m.
const route = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.05 },
]);
const plane = makePlane(10, 20.025);
const square = (lat: number, lon: number, half: number): [number, number][] => [
  [lat - half, lon - half],
  [lat - half, lon + half],
  [lat + half, lon + half],
  [lat + half, lon - half],
  [lat - half, lon - half],
];

const lake = (
  id: number,
  name: string | undefined,
  lat: number,
  lon: number,
  half: number,
): ReducedElement => ({
  type: 'way',
  id,
  tags: { natural: 'water', water: 'lake', ...(name ? { name } : {}) },
  geom: square(lat, lon, half),
});

describe('water near the route', () => {
  it('finds a named lake with distance, side and the stretch of road it borders', () => {
    const rows = buildWater(route, plane, [lake(1, 'Lake Example', 10.004, 20.025, 0.001)]);
    expect(rows).toHaveLength(1);
    const r = rows[0]!;
    expect(r.name).toBe('Lake Example');
    expect(r.kind).toBe('lake');
    expect(r.side).toBe('left');
    expect(r.nearestM).toBeGreaterThan(300);
    expect(r.nearestM).toBeLessThan(360);
    expect(r.atM).toBeGreaterThan(2000);
    expect(r.atM).toBeLessThan(3200);
    expect(r.fromM).toBeLessThan(r.atM);
    expect(r.toM).toBeGreaterThan(r.atM);
  });
  it('puts a lake south of an eastbound road on the right', () => {
    expect(buildWater(route, plane, [lake(1, 'South Lake', 9.996, 20.025, 0.001)])[0]?.side).toBe(
      'right',
    );
  });
  it('drops water more than a kilometer away', () => {
    expect(buildWater(route, plane, [lake(1, 'Far Lake', 10.02, 20.025, 0.001)])).toEqual([]);
  });
  it('drops small unnamed ponds and keeps big unnamed lakes', () => {
    const rows = buildWater(route, plane, [
      lake(1, undefined, 10.003, 20.01, 0.0003),
      lake(2, undefined, 10.004, 20.04, 0.003),
    ]);
    expect(rows.map((r) => r.ids)).toEqual([['w2']]);
  });
  it('merges pieces of one named water body', () => {
    const rows = buildWater(route, plane, [
      lake(1, 'Big Reservoir', 10.004, 20.01, 0.001),
      lake(2, 'Big Reservoir', 10.004, 20.04, 0.001),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.ids).toEqual(['w1', 'w2']);
    expect(rows[0]?.fromM).toBeLessThan(1500);
    expect(rows[0]?.toM).toBeGreaterThan(3500);
  });
  it('lists each separate stretch of road that has the water in range', () => {
    const rows = buildWater(route, plane, [
      lake(1, 'Twin Reservoir', 10.004, 20.01, 0.001),
      lake(2, 'Twin Reservoir', 10.004, 20.04, 0.001),
    ]);
    expect(rows[0]?.spans).toHaveLength(2);
    expect(rows[0]?.spans[0]?.[1]).toBeLessThan(rows[0]?.spans[1]?.[0] ?? 0);
    const one = buildWater(route, plane, [lake(1, 'Single Lake', 10.004, 20.025, 0.001)]);
    expect(one[0]?.spans).toEqual([[one[0]?.fromM, one[0]?.toM]]);
  });
  it('reports a body the road runs through as on the route', () => {
    const rows = buildWater(route, plane, [lake(1, 'Causeway Lake', 10, 20.025, 0.002)]);
    expect(rows[0]).toMatchObject({ nearestM: 0, side: 'on' });
  });
  it('reads rivers, canals and coastline as lines; unnamed streams are dropped', () => {
    const line = (id: number, tags: Record<string, string>): ReducedElement => ({
      type: 'way',
      id,
      tags,
      geom: [
        [10.003, 20],
        [10.003, 20.05],
      ],
    });
    const rows = buildWater(route, plane, [
      line(1, { waterway: 'river', name: 'Test Creek' }),
      line(2, { waterway: 'canal' }),
      line(3, { natural: 'coastline' }),
    ]);
    expect(rows.map((r) => [r.name, r.kind])).toEqual([
      ['Test Creek', 'river'],
      [null, 'coastline'],
    ]);
  });
});

describe('the water query', () => {
  it('asks for the waters within one kilometer of the route line', () => {
    const q = waterQuery('1.0,2.0,3.0,4.0');
    expect(q).toContain('around:1000,1.0,2.0,3.0,4.0');
    expect(q).toContain('coastline');
    expect(q).toContain('out tags geom');
  });
});
