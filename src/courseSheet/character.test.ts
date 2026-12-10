import { describe, expect, it } from 'vitest';
import { buildCharacter, parseLocalBuilt } from './character';
import { makePlane, makeRoute, type XY } from './geo';

const plane = makePlane(38, -122);
const route = makeRoute([plane.ll(0, 0), plane.ll(100, 0)]);
function xml(features: { tags: Record<string, string>; points: XY[] }[]): string {
  let id = 0;
  const nodes: string[] = [];
  const ways = features.map((f, i) => {
    const refs = f.points.map(([x, y]) => {
      const p = plane.ll(x, y);
      nodes.push(`<node id="${++id}" lat="${p.lat}" lon="${p.lon}"/>`);
      return id;
    });
    return `<way id="${i + 1}">${refs.map((n) => `<nd ref="${n}"/>`).join('')}${Object.entries(
      f.tags,
    )
      .map(([k, v]) => `<tag k="${k}" v="${v}"/>`)
      .join('')}</way>`;
  });
  return `<osm version="0.6">${nodes.join('')}${ways.join('')}</osm>`;
}
const box = (x: number, y: number, w: number, h: number): XY[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];
const analyze = (features: Parameters<typeof xml>[0]) =>
  buildCharacter(route, parseLocalBuilt(xml(features), plane), plane);

describe('measured roadside character', () => {
  it('keeps residential landuse without footprints residential and marks the gap', () => {
    const c = analyze([{ tags: { landuse: 'residential' }, points: box(-10, 5, 130, 50) }]);
    expect(c.segments[0]!.left.class).toBe('residential');
    expect(c.segments[0]!.left.footprintsUnmapped).toBe(true);
    expect(c.segments[0]!.right.class).toBe('unknown');
    expect(c.medianSetbackM).toBeNull();
  });
  it('measures nearest house edge, footprint and tagged levels on the correct side', () => {
    const c = analyze([
      { tags: { building: 'house', 'building:levels': '2' }, points: box(0, 12, 25, 10) },
    ]);
    const f = c.segments[0]!.left;
    expect(f.class).toBe('residential');
    expect(f.setbackM).toBeCloseTo(12, 3);
    expect(f.buildingAreaM2).toBeCloseTo(250, 3);
    expect(f.buildingLevels).toBe(2);
    expect(c.segments[0]!.right.buildingId).toBeNull();
    expect(c.buildings[0]!.rings[0]).toHaveLength(5);
  });
  it.each([
    [{ building: 'retail' }, 'main-street/retail'],
    [{ building: 'commercial' }, 'commercial/office-park'],
    [{ building: 'warehouse' }, 'industrial/warehouse'],
    [{ amenity: 'school' }, 'school/park/green'],
    [{ landuse: 'orchard' }, 'farmland/orchard/vineyard'],
    [{ landuse: 'meadow' }, 'open/grassland'],
    [{ natural: 'wood' }, 'woodland'],
  ])('classifies explicit evidence %j as %s', (tags, expected) => {
    const c = analyze([{ tags: tags as Record<string, string>, points: box(-10, 8, 130, 28) }]);
    expect(c.segments[0]!.left.class).toBe(expected);
  });
  it('records parking and tree rows without claiming an open field', () => {
    const c = analyze([
      { tags: { amenity: 'parking' }, points: box(-10, 8, 130, 28) },
      {
        tags: { natural: 'tree_row' },
        points: [
          [0, 10],
          [100, 10],
        ],
      },
    ]);
    expect(c.segments[0]!.left.parkingShare).toBeGreaterThan(0);
    expect(c.segments[0]!.left.treeRow).toBe(true);
    expect(c.segments[0]!.left.openFieldShare).toBe(0);
  });
  it('coalesces each side independently, covers the partial end, and weights shares by distance', () => {
    const c = analyze([{ tags: { landuse: 'residential' }, points: box(-10, 5, 130, 50) }]);
    expect(c.runs).toHaveLength(2);
    expect(c.runs[0]).toMatchObject({
      side: 'left',
      fromM: 0,
      toM: route.length,
      class: 'residential',
    });
    expect(c.shares.residential).toBeCloseTo(0.5);
    expect(Object.values(c.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(c.segments.at(-1)!.toM).toBe(route.length);
    expect(analyze([{ tags: { landuse: 'residential' }, points: box(-10, 5, 130, 50) }])).toEqual(
      c,
    );
  });
  it('does not infer a type for an untyped building or a height from levels', () => {
    const c = analyze([
      { tags: { building: 'yes', 'building:levels': '2' }, points: box(0, 12, 25, 10) },
    ]);
    expect(c.segments[0]!.left.class).toBe('unknown');
    expect(c.buildings[0]!.heightM).toBeNull();
  });
  it('rejects untrusted XML entities, truncation and missing references', () => {
    expect(() =>
      parseLocalBuilt('<!DOCTYPE osm [<!ENTITY x SYSTEM "file:///etc/passwd">]><osm/>', plane),
    ).toThrow();
    expect(() => parseLocalBuilt('<osm>', plane)).toThrow();
    expect(() =>
      parseLocalBuilt(
        '<osm><way id="1"><nd ref="4"/><nd ref="5"/><tag k="building" v="house"/></way></osm>',
        plane,
      ),
    ).toThrow(/missing node/);
  });
});

it('retains multipolygon holes instead of filling residential courtyards', () => {
  const source = xml([
    { tags: {}, points: box(-10, -50, 130, 100) },
    { tags: {}, points: box(-5, 5, 120, 40) },
  ]).replace(
    '</osm>',
    '<relation id="10"><member type="way" ref="1" role="outer"/><member type="way" ref="2" role="inner"/><tag k="landuse" v="residential"/><tag k="type" v="multipolygon"/></relation></osm>',
  );
  const f = parseLocalBuilt(source, plane);
  expect(f.features[0]!.areaM2).toBeCloseTo(8200, 2);
  expect(buildCharacter(route, f, plane).segments[0]!.left.class).toBe('unknown');
});

it('reports and skips incomplete relations while retaining complete residential landuse', () => {
  const source = xml([{ tags: { landuse: 'residential' }, points: box(-10, 5, 130, 50) }]).replace(
    '</osm>',
    '<relation id="99"><member type="way" ref="999" role="outer"/><tag k="landuse" v="forest"/><tag k="type" v="multipolygon"/></relation></osm>',
  );
  const parsed = parseLocalBuilt(source, plane);
  const c = buildCharacter(route, parsed, plane);
  expect(c.warnings).toHaveLength(1);
  expect(c.warnings[0]).toContain('999');
  expect(c.segments[0]!.left.class).toBe('residential');
});

it('does not let a house ahead of the bin turn the current frontage residential', () => {
  const c = analyze([{ tags: { building: 'house' }, points: box(40, 12, 10, 10) }]);
  expect(c.segments[0]!.left.class).toBe('unknown');
});
it('records point-mapped shops, parking and street trees without inventing polygon cover', () => {
  const p = plane.ll(12, 16);
  const source = `<osm><node id="1" lat="${p.lat}" lon="${p.lon}"><tag k="shop" v="bakery"/></node><node id="2" lat="${p.lat}" lon="${p.lon}"><tag k="natural" v="tree"/></node><node id="3" lat="${p.lat}" lon="${p.lon}"><tag k="amenity" v="parking"/></node></osm>`;
  const f = buildCharacter(route, parseLocalBuilt(source, plane), plane).segments[0]!.left;
  expect(f.class).toBe('main-street/retail');
  expect(f.treePoints).toBe(1);
  expect(f.parkingPoint).toBe(true);
  expect(f.treeCoverShare).toBe(0);
  expect(f.parkingShare).toBe(0);
});
it('skips a relation with a closed outer and an unclosed inner instead of filling the hole', () => {
  const source = xml([
    { tags: {}, points: box(-10, -50, 130, 100) },
    {
      tags: {},
      points: [
        [0, 10],
        [100, 10],
        [100, 40],
      ],
    },
  ]).replace(
    '</osm>',
    '<relation id="10"><member type="way" ref="1" role="outer"/><member type="way" ref="2" role="inner"/><tag k="landuse" v="residential"/></relation></osm>',
  );
  const c = buildCharacter(route, parseLocalBuilt(source, plane), plane);
  expect(c.warnings).toHaveLength(1);
  expect(c.shares.unknown).toBeCloseTo(1);
});

it.each([{ building: 'school' }, { shop: 'supermarket' }])(
  'uses mapped area use without requiring a second tag: %j',
  (tags) => {
    const c = analyze([{ tags: tags as Record<string, string>, points: box(-10, 8, 130, 28) }]);
    expect(c.segments[0]!.left.class).toBe(
      'building' in tags ? 'school/park/green' : 'main-street/retail',
    );
  },
);
