import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lookForCourse } from './courseLook';

const sheet = (id: string) => JSON.parse(readFileSync(`courses-src/${id}/out/sheet.json`, 'utf8'));
const course = (id: string) => JSON.parse(readFileSync(`courses-src/${id}/course.json`, 'utf8'));

describe('compiled look recipes', () => {
  it.each(['cantua-creek', 'snelling', 'regalado'])('uses actual farmland cover: %s', (id) => {
    expect(lookForCourse(id, sheet(id), course(id)).biome).toBe('valley-farmland');
  });
  it('keeps oak hills distinct from evergreen forest', () => {
    expect(lookForCourse('preview', sheet('berkeley-hills'), course('berkeley-hills')).biome).toBe(
      'dry-foothill-oak',
    );
  });
  it('finds redwood and coast stretches in the real coastal sheet', () => {
    const look = lookForCourse('preview', sheet('pescadero'), course('pescadero'));
    expect(look.stretches.some((s) => s.biome === 'redwood')).toBe(true);
    expect(look.stretches.some((s) => s.biome === 'coast')).toBe(true);
  });
  it('reads Pine Flat, including unavailable canopy samples', () => {
    const look = lookForCourse('preview', sheet('pine-flat'), course('pine-flat'));
    expect(look.stretches.length).toBeGreaterThan(10);
    expect(JSON.parse(JSON.stringify(look))).toEqual(look);
  });
  // Only road-race sheets exist in this checkout. These are explicit classification variants,
  // not claims that the source race is a criterium, airport, or business park.
  it.each([
    ['city-streets', { kind: 'criterium' }, []],
    ['business-park', { kind: 'criterium' }, [{ name: 'Business Park Drive' }]],
    ['airport-flat-open', { kind: 'circuit' }, [{ name: 'Airport Road' }]],
  ])('classifies %s from kind and road evidence', (biome, metadata, roads) => {
    expect(lookForCourse('preview', { ...sheet('snelling'), roads }, metadata).biome).toBe(biome);
  });
  it('uses the pine kit for inland evergreen cover (real coastal cover, sea removed)', () => {
    const source = sheet('pescadero');
    expect(
      lookForCourse(
        'preview',
        { ...source, sea: null, points: source.points.map((p: object) => ({ ...p, seaM: null })) },
        {},
      ).stretches.some((s) => s.biome === 'wooded-foothill-pine'),
    ).toBe(true);
  });
  it.each([
    ['02-27', 'green'],
    ['07-17', 'gold'],
    ['05-29', 'transition'],
  ])('tints %s as %s', (date, season) => {
    expect(lookForCourse('preview', sheet('snelling'), { race: { date } }).season).toBe(season);
  });
  it('is deterministic, pure, and handles missing layers without inventing water', () => {
    const source = sheet('pine-flat');
    const before = JSON.stringify(source);
    expect(lookForCourse('preview', source, {})).toEqual(lookForCourse('preview', source, {}));
    expect(JSON.stringify(source)).toBe(before);
    expect(lookForCourse('preview', {}, {}).water).toEqual([]);
  });
});

it('does not flatten a whole rural course because one short road serves an airport', () => {
  const source = sheet('snelling');
  const look = lookForCourse(
    'preview',
    { ...source, roads: [{ name: 'Airport Road', fromM: 0, toM: 500 }] },
    {},
  );
  expect(look.stretches[0]!.biome).toBe('airport-flat-open');
  expect(look.biome).toBe('valley-farmland');
});
it('uses conservative oak hills for unavailable land cover', () => {
  expect(lookForCourse('preview', {}, {}).biome).toBe('dry-foothill-oak');
});

it('keeps pasture/hay free of row crops while cultivated stretches use the field kit', () => {
  const source = sheet('snelling');
  const look = lookForCourse('preview', source, {});
  const pasture = source.points.find(
    (p: { trees: { left: { landCover: string }; right: { landCover: string } } }) =>
      p.trees.left.landCover === 'Pasture/hay' && p.trees.right.landCover === 'Pasture/hay',
  );
  expect(look.stretches.find((s) => s.fromM === pasture.atM)!.crops).toBe(false);
  expect(look.stretches.some((s) => s.crops)).toBe(true);
});

it.each([undefined, {}])('uses a neutral season and city biome without a sheet: %s', (missing) => {
  expect(
    lookForCourse('crit', missing, { kind: 'criterium', race: { date: '07-01' } }),
  ).toMatchObject({
    biome: 'city-streets',
    season: 'unknown',
    water: [],
  });
});
it('uses a neutral season when neither source provides a date', () => {
  expect(lookForCourse('road', { route: { lengthM: 1000 } }, {}).season).toBe('unknown');
});

it.each([
  'early-birds',
  'helen-pool-fourth-of-july-criterium',
  'oakland-grand-prix',
  'dash-for-cash',
  'shea-center-criterium',
])('uses majority measured office frontage for %s', (id) => {
  const look = lookForCourse(id, sheet(id), course(id));
  expect(look.biome).toBe('business-park');
  expect(look.stretches.every((s) => s.biome === 'business-park')).toBe(true);
});
it('does not turn missing or minority office evidence into an office park', () => {
  for (const share of [0, 0.49])
    expect(
      lookForCourse(
        'test',
        { character: { shares: { 'commercial/office-park': share } } },
        { shape: 'loop', kind: 'criterium' },
      ).biome,
    ).toBe('city-streets');
});
it('carries only loop crowd extents into the render summary', () => {
  const dressing = { crowd: { beforeM: 60, afterM: 40 } };
  expect(lookForCourse('test', {}, { shape: 'loop', dressing }).crowd).toEqual(dressing.crowd);
  expect(lookForCourse('test', {}, { dressing }).crowd).toBeUndefined();
});
