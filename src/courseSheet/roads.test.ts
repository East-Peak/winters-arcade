import { describe, expect, it } from 'vitest';
import { makePlane, makeRoute } from './geo';
import type { ReducedElement } from './overpass';
import {
  buildRoads,
  mergeSlivers,
  parseLanes,
  parseWidthM,
  roadsQuery,
  type Stretch,
} from './roads';

// An invented road due east along latitude 10; 0.001 degrees is about 110 m.
const route = makeRoute([
  { lat: 10, lon: 20 },
  { lat: 10, lon: 20.03 },
]);
const plane = makePlane(10, 20.015);

const way = (
  id: number,
  tags: Record<string, string>,
  geom: [number, number][],
): ReducedElement => ({
  type: 'way',
  id,
  tags,
  geom,
});

describe('road stretches', () => {
  it('names the road and keeps only tagged values; the rest are unknown (null)', () => {
    const rows = buildRoads(route, plane, [
      way(1, { name: 'Test Road', highway: 'secondary', surface: 'asphalt', lanes: '2' }, [
        [10.00005, 19.999],
        [10.00005, 20.031],
      ]),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: 'Test Road',
      highway: 'secondary',
      surface: 'asphalt',
      smoothness: null,
      lanes: 2,
      width: null,
      wayIds: [1],
    });
    expect(rows[0]?.fromM).toBe(0);
    expect(rows[0]?.toM).toBe(Math.round(route.length));
  });
  it('switches stretch where the road changes', () => {
    const rows = buildRoads(route, plane, [
      way(1, { name: 'First Road', highway: 'residential' }, [
        [10.00003, 19.999],
        [10.00003, 20.015],
      ]),
      way(2, { name: 'Second Road', highway: 'tertiary', surface: 'gravel' }, [
        [10.00003, 20.015],
        [10.00003, 20.031],
      ]),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['First Road', 'Second Road']);
    expect(rows[1]?.surface).toBe('gravel');
    expect(rows[0]?.surface).toBeNull();
  });
  it('ignores a crossing road whose direction disagrees with the route', () => {
    const rows = buildRoads(route, plane, [
      way(1, { name: 'Test Road', highway: 'secondary' }, [
        [10.00003, 19.999],
        [10.00003, 20.031],
      ]),
      way(2, { name: 'Cross Street', highway: 'residential' }, [
        [9.999, 20.015],
        [10.001, 20.015],
      ]),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Test Road']);
  });
  it('accepts a way drawn in the opposite direction', () => {
    const rows = buildRoads(route, plane, [
      way(1, { name: 'Backwards Road', highway: 'secondary' }, [
        [10.00003, 20.031],
        [10.00003, 19.999],
      ]),
    ]);
    expect(rows[0]?.name).toBe('Backwards Road');
  });
  it('marks stretches with no road nearby as unmatched, with nothing guessed', () => {
    const rows = buildRoads(route, plane, []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ matched: false, name: null, highway: null, surface: null });
  });
});

const st = (fromM: number, toM: number, name: string | null): Stretch => ({
  fromM,
  toM,
  name,
  highway: name ? 'residential' : null,
  surface: null,
  smoothness: null,
  lanes: null,
  width: null,
  wayIds: [],
  matched: name !== null,
});

describe('merging slivers', () => {
  it('folds a stretch under 100 m into its longer neighbor', () => {
    const out = mergeSlivers([st(0, 400, 'A'), st(400, 450, 'B'), st(450, 1000, 'C')], 100);
    expect(out.map((s) => [s.name, s.fromM, s.toM])).toEqual([
      ['A', 0, 400],
      ['C', 400, 1000],
    ]);
  });
  it('joins what becomes the same road', () => {
    const out = mergeSlivers([st(0, 400, 'A'), st(400, 440, 'B'), st(440, 900, 'A')], 100);
    expect(out.map((s) => [s.name, s.fromM, s.toM])).toEqual([['A', 0, 900]]);
  });
  it('leaves a lone short stretch alone', () => {
    expect(mergeSlivers([st(0, 50, 'A')], 100)).toHaveLength(1);
  });
});

describe('the roads query', () => {
  it('looks within 30 m of the route line', () => {
    expect(roadsQuery('1.0,2.0')).toContain('way["highway"](around:30,1.0,2.0)');
  });
});

describe('widths in meters', () => {
  it('reads plain numbers and meters', () => {
    expect(parseWidthM('7')).toBe(7);
    expect(parseWidthM('7.5')).toBe(7.5);
    expect(parseWidthM('7,5')).toBe(7.5);
    expect(parseWidthM('6 m')).toBe(6);
    expect(parseWidthM('6m')).toBe(6);
  });
  it('converts feet, and feet and inches', () => {
    expect(parseWidthM('24 ft')).toBeCloseTo(7.315, 2);
    expect(parseWidthM('24ft')).toBeCloseTo(7.315, 2);
    expect(parseWidthM("24'")).toBeCloseTo(7.315, 2);
    expect(parseWidthM('20 feet')).toBeCloseTo(6.096, 2);
    expect(parseWidthM(`12'6"`)).toBeCloseTo(3.81, 2);
    expect(parseWidthM(`12' 6"`)).toBeCloseTo(3.81, 2);
  });
  it('turns anything else into unknown', () => {
    for (const t of ['wide', '7 yards', '7;8', '', '-3', '0', '7 m 3', undefined, '1e9', '500']) {
      expect(parseWidthM(t)).toBeNull();
    }
  });
  it('carries the converted width into a stretch', () => {
    const rows = buildRoads(route, plane, [
      way(1, { highway: 'residential', width: '24 ft', lanes: '2;3' }, [
        [10.00003, 19.999],
        [10.00003, 20.031],
      ]),
    ]);
    expect(rows[0]?.width).toBeCloseTo(7.3, 1);
    expect(rows[0]?.lanes).toBeNull();
  });
});

describe('lane counts', () => {
  it('accept whole numbers only', () => {
    expect(parseLanes('2')).toBe(2);
    expect(parseLanes('2;3')).toBeNull();
    expect(parseLanes('two')).toBeNull();
    expect(parseLanes('0')).toBeNull();
    expect(parseLanes('40')).toBeNull();
  });
});
