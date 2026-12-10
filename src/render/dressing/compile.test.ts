import { expect, it } from 'vitest';
import { compileDressing, type DressingSource, type Observation } from './compile';
import game from '../../../courses-src/cats-hill-classic/out/game.json';
const route = {
  id: 'test/v1',
  sha256: 'a'.repeat(64),
  frameSha256: 'c'.repeat(64),
  direction: 'forward' as const,
  startAnchor: 'line',
  lengthM: 100,
};
const sectors = [{ ...game.sectors[0]!, realStartM: 0, realEndM: 100, gameStart: 0, gameEnd: 200 }];
const cell = (value: unknown) => ({
  state: 'value' as const,
  value,
  confidence: 'high' as const,
  basis: 'observation' as const,
});
function source(): DressingSource {
  return {
    schema: 1,
    id: 'test',
    route,
    stretches: [{ id: 'lower', fromM: 0, toM: 100 }],
    anchors: [],
    layers: {
      generated: [
        {
          target: 'lower',
          side: -1,
          properties: { fence: cell('dressingPicket'), surface: cell('concrete') },
        },
      ],
      reference: [],
      owner: [],
    },
  };
}
it('maps real meters and resolves each property and side, preserving explicit absence and uncertainty', () => {
  const s = source();
  s.layers.reference.push({
    target: 'lower',
    side: -1,
    properties: { fence: cell('dressingWoodFence') },
  });
  s.layers.owner.push({
    target: 'lower',
    side: -1,
    properties: {
      fence: { state: 'none' },
      surface: { state: 'inherit' },
      tree: { state: 'unknown' },
    },
  });
  const out = compileDressing(s, route, sectors);
  expect(out.stretches[0]).toMatchObject({
    fromM: 0,
    toM: 200,
    side: -1,
    fence: null,
    surface: 'concrete',
  });
  expect(out.resolved['lower:-1']!.fence).toMatchObject({ state: 'none', layer: 'owner' });
  expect(out.resolved['lower:-1']!.tree).toMatchObject({ state: 'unknown', layer: 'owner' });
  expect(out.stretches[1]!.fence).toBeNull();
});
it('maps every anchor independently across nonuniform compression and preserves declared order', () => {
  const s = source();
  s.anchors = [{ id: 'flags', stretch: 'lower', positionsM: [20, 80], order: 0 }];
  s.layers.owner.push({
    target: 'flags',
    side: 1,
    properties: { asset: { ...cell('dressingFlag'), basis: 'art-direction' }, lateral: cell(8) },
  });
  expect(compileDressing(s, route, sectors).fixtures.map((p) => p.atM)).toEqual([40, 160]);
  expect(() => compileDressing(s, { ...route, sha256: 'b'.repeat(64) }, sectors)).toThrow(/route/);
  expect(() => compileDressing(s, { ...route, direction: 'reverse' }, sectors)).toThrow(/route/);
  expect(() => compileDressing(s, { ...route, startAnchor: 'other' }, sectors)).toThrow(/route/);
});
it('requires explicit lap wrap and splits it without losing its stable id', () => {
  const s = source();
  s.stretches = [{ id: 'lower', fromM: 90, toM: 10, wrap: true }];
  expect(
    compileDressing(s, route, sectors)
      .stretches.filter((r) => r.side === -1)
      .map((r) => [r.fromM, r.toM]),
  ).toEqual([
    [0, 20],
    [180, 200],
  ]);
  s.stretches[0]!.wrap = false;
  expect(() => compileDressing(s, route, sectors)).toThrow(/range/);
});
it.each(['target', 'asset', 'spacing', 'overlap', 'range', 'duplicate', 'property', 'art'])(
  'rejects invalid %s before rendering',
  (kind) => {
    const s = source();
    if (kind === 'target') s.layers.owner.push({ target: 'gone', side: 1, properties: {} });
    if (kind === 'asset') s.layers.generated[0]!.properties.fence = cell('missing');
    if (kind === 'spacing') s.layers.generated[0]!.properties.treeEveryM = cell(0);
    if (kind === 'overlap') s.stretches.push({ id: 'other', fromM: 50, toM: 90 });
    if (kind === 'range') s.stretches[0]!.toM = 101;
    if (kind === 'duplicate') s.layers.generated.push(structuredClone(s.layers.generated[0]!));
    if (kind === 'property') s.layers.generated[0]!.properties.brand = cell('anything');
    if (kind === 'art')
      s.layers.generated[0]!.properties.fence = {
        ...cell('dressingPicket'),
        basis: 'art-direction',
      };
    expect(() => compileDressing(s, route, sectors)).toThrow();
  },
);
it('is independent of input record and property order', () => {
  const s = source();
  s.layers.reference.push({
    target: 'lower',
    side: 1,
    properties: { surface: cell('asphalt'), tree: cell('dressingTree') },
  });
  const reversed = structuredClone(s);
  for (const layer of Object.values(reversed.layers)) {
    layer.reverse();
    for (const row of layer)
      row.properties = Object.fromEntries(
        Object.entries(row.properties).reverse(),
      ) as Observation['properties'];
  }
  expect(JSON.stringify(compileDressing(reversed, route, sectors))).toBe(
    JSON.stringify(compileDressing(s, route, sectors)),
  );
});

it('keeps the checked-in runtime artifact equal to the compiled source and actual route hash', async () => {
  const { catsHillSource } = await import('./catsHill');
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256')
    .update(readFileSync('courses-src/cats-hill-classic/route.gpx'))
    .digest('hex');
  expect(catsHillSource.route.sha256).toBe(hash);
  const course = JSON.parse(readFileSync('courses-src/cats-hill-classic/course.json', 'utf8'));
  const frameSha256 = createHash('sha256')
    .update(JSON.stringify([course.route, course.start, course.units]))
    .digest('hex');
  expect(catsHillSource.route.frameSha256).toBe(frameSha256);
  const expected = compileDressing(
    catsHillSource,
    { ...catsHillSource.route, sha256: hash, frameSha256 },
    game.sectors,
  );
  expect(
    JSON.parse(readFileSync('courses-src/cats-hill-classic/out/dressing.json', 'utf8')),
  ).toEqual(expected);
  const shuffled = structuredClone(catsHillSource);
  shuffled.anchors.reverse();
  shuffled.stretches.reverse();
  for (const rows of Object.values(shuffled.layers)) rows.reverse();
  expect(
    JSON.stringify(compileDressing(shuffled, shuffled.route, [...game.sectors].reverse())),
  ).toBe(JSON.stringify(expected));
});

it('compiles real-meter density spacing through the distance mapping', () => {
  const s = source();
  s.layers.generated[0]!.properties.treeEveryM = cell(10);
  expect(compileDressing(s, route, sectors).stretches[0]!.treeEveryM).toBe(20);
});

it('rejects a changed independently supplied coordinate-frame hash', () => {
  const s = source();
  s.route.frameSha256 = 'c'.repeat(64);
  expect(() => compileDressing(s, { ...s.route, frameSha256: 'd'.repeat(64) }, sectors)).toThrow(
    /route/,
  );
});

it('rejects coercible non-string asset ids', () => {
  const s = source();
  s.layers.generated[0]!.properties.fence = cell(['dressingPicket']);
  expect(() => compileDressing(s, route, sectors)).toThrow();
});

it('resolves mapped frontage intervals under persistent sided owner corrections', () => {
  const s = source();
  s.layers.generated[0]!.properties.frontage = cell([{ fromM: 0, toM: 100, class: 'residential' }]);
  expect(compileDressing(s, route, sectors).stretches[0]!.frontage).toEqual([
    { fromM: 0, toM: 200, class: 'residential' },
  ]);
  s.layers.owner.push({
    target: 'lower',
    side: -1,
    properties: { frontage: cell('school/park/green') },
  });
  expect(compileDressing(s, route, sectors).stretches[0]!.frontage).toEqual([
    { fromM: 0, toM: 200, class: 'school/park/green' },
  ]);
  s.layers.owner[0]!.properties.frontage = { state: 'none' };
  expect(compileDressing(s, route, sectors).stretches[0]!.frontage).toEqual([]);
  s.layers.owner[0]!.properties.frontage = { state: 'inherit' };
  s.layers.generated[0]!.properties.frontage = cell([{ fromM: 0, toM: 101, class: 'residential' }]);
  expect(() => compileDressing(s, route, sectors)).toThrow();
});
