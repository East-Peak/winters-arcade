import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerInspectionLook } from '../app/inspectionLook';
import { planFrontage } from './frontagePlan';
import { boxesOverlap, roadClear } from './urbanPlan';
import { dressingFor, dressingAt } from './courseDressing';
import { dressingProps } from './props/courseDressing';
import { describeProps } from './props/propHarness';
import { PROP_LIBRARY } from './props/index';
import { PropBuilder } from './props/propKit';

const read = (name: string) =>
  JSON.parse(readFileSync(`courses-src/cats-hill-classic/out/${name}.json`, 'utf8'));
async function setup() {
  const course = buildCompiledCourse('cats-hill-classic', read('game'), read('road'));
  await registerInspectionLook(course);
  const track = course.build(1);
  return { track, plan: () => planFrontage(track, read('frontage'), 'city-streets') };
}
describeProps('reference lap dressing', dressingProps);
it('covers the lap without gaps; is opt-in and preserves uncertain upper stretches', async () => {
  const data = dressingFor('cats-hill-classic')!;
  expect(dressingFor('watsonville')).toBeUndefined();
  expect(data.stretches[0]!.fromM).toBe(0);
  const { track } = await setup();
  expect(data.stretches.at(-1)!.toM).toBeCloseTo(track.length, 8);
  const left = data.stretches.filter((s) => s.side === -1);
  left.slice(1).forEach((s, i) => expect(s.fromM).toBe(left[i]!.toM));
  expect(dressingAt(data, 100)!.surface).toBe('concrete');
  expect(dressingAt(data, 560)!.surface).toBe('asphalt');
  expect(dressingAt(data, 700)!.confidence).toBe('low');
  expect(dressingAt(data, 1400)!.surface).toBe('concrete');
});
it('places original priority pieces deterministically, outside the entire road and all occupancy', async () => {
  const { track, plan } = await setup();
  const a = plan();
  expect(a).toEqual(plan());
  for (const prop of [
    'dressingVictorian',
    'dressingBungalow',
    'dressingPicket',
    'dressingBanner',
    'dressingFlag',
    'dressingWall',
    'dressingUtility',
    'dressingOfficialTent',
  ])
    expect(
      a.placements.some((p) => p.prop === prop),
      prop,
    ).toBe(true);
  for (const p of a.occupied.filter((p) => p.prop !== 'archPost')) {
    expect(roadClear(track, p, 0.15), `${p.prop}@${p.s}`).toBe(true);
    for (const q of a.occupied)
      if (p !== q) expect(boxesOverlap(p, q), `${p.prop}/${q.prop}`).toBe(false);
  }
  expect(a.placements.some((p) => /storefront|curbCar/.test(p.prop))).toBe(false);
});
it('new pieces stay inside their occupied envelopes and a 55k triangle / 35 flat-batch allowance', async () => {
  const { plan } = await setup();
  const a = plan();
  let triangles = 0;
  const batches = new Set<string>();
  for (const p of a.placements.filter((p) => p.prop.startsWith('dressing'))) {
    const spec = PROP_LIBRARY.find((s) => s.id === p.prop)!;
    const b = new PropBuilder();
    spec.build(b, p.variant);
    const g = b.build();
    g.computeBoundingBox();
    const box = a.occupied.find((q) => q === p)!;
    expect(
      Math.max(Math.abs(g.boundingBox!.min.x), Math.abs(g.boundingBox!.max.x)),
    ).toBeLessThanOrEqual(box.hx + 0.001);
    expect(
      Math.max(Math.abs(g.boundingBox!.min.z), Math.abs(g.boundingBox!.max.z)),
    ).toBeLessThanOrEqual(box.hz + 0.001);
    triangles += b.triangleCount;
    batches.add(`${Math.floor(p.x / 96)}:${Math.floor(p.z / 96)}`);
    g.dispose();
  }
  expect(triangles).toBeGreaterThan(1000);
  expect(triangles).toBeLessThan(55000);
  expect(batches.size).toBeLessThan(35);
});

it('grounds yard flags on terrain and keeps curb flags on the raised apron in the assembled world', async () => {
  const { createTerrainField } = await import('./terrainField');
  const { planWorld } = await import('./worldPlan');
  const { surfaceAt } = await import('./terrainMesh');
  const { sidewalkOuter } = await import('./urbanPlan');
  const { toWorld } = await import('../track/query');
  const { track } = await setup();
  const field = createTerrainField(track);
  const world = planWorld(track, field, 4.5);
  const flags = world.roadside.placements.filter((p) => p.prop === 'dressingFlag');
  expect(flags.some((p) => Math.abs(p.lateral) > 8)).toBe(true);
  expect(flags.some((p) => Math.abs(p.lateral) < 8)).toBe(true);
  for (const p of flags) {
    const onLot = Math.abs(p.lateral) > sidewalkOuter(track, p.s, Math.sign(p.lateral));
    expect(p.y).toBeCloseTo(
      onLot ? surfaceAt(field, p.x, p.z) : toWorld(track, p.s, 0).y + 0.15,
      5,
    );
  }
});

it('pins the revised Cats Hill placement including upper residential coverage', async () => {
  const { plan } = await setup();
  const bytes = JSON.stringify(plan().placements, (_key, value) =>
    typeof value === 'number' ? Math.round(value * 1e8) / 1e8 : value,
  );
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    // Unreleased course: 462 heights follow mapped survey elevations; all 552 placements retained.
    'b3d5aa51b73d0e0e9247c0bca99813f8b5b702b7df27003146999e70691d95a6',
  );
});

it('gives houses seeded paint, distinct silhouettes and cheaper distant models', () => {
  const ids = ['dressingVictorian', 'dressingBayHouse', 'dressingCottage', 'dressingTurret'];
  const shapes = new Set<string>();
  for (const id of ids) {
    const spec = dressingProps.find((p) => p.id === id)!;
    expect(spec, id).toBeDefined();
    const colors = new Set<string>();
    for (let seed = 0; seed < 7; seed++) {
      const b = new PropBuilder();
      spec.build(b, seed);
      const near = b.build(),
        far = b.bakeFigures(true)!;
      expect(far).not.toBeNull();
      expect((far.index?.count ?? far.getAttribute('position').count) / 3).toBeLessThan(
        b.triangleCount,
      );
      colors.add(
        createHash('sha256')
          .update(Buffer.from(near.getAttribute('color').array.buffer))
          .digest('hex'),
      );
      if (seed === 0)
        shapes.add(
          createHash('sha256')
            .update(Buffer.from(near.getAttribute('position').array.buffer))
            .digest('hex'),
        );
      near.dispose();
      far.dispose();
    }
    expect(colors.size).toBe(7);
  }
  expect(shapes.size).toBe(4);
});

it('retains houses on both upper residential sides, with park frontage still open', async () => {
  const { plan } = await setup();
  const houses = plan().buildings.filter((p) => p.prop.startsWith('dressing'));
  for (const [from, to] of [
    [660, 735],
    [735, 789],
    [996, 1120],
  ])
    for (const side of [-1, 1])
      expect(
        houses.filter((p) => p.s >= from! && p.s < to! && Math.sign(p.lateral) === side).length,
        `${from}:${side}`,
      ).toBeGreaterThanOrEqual(2);
  expect(houses.some((p) => p.s > 825 && p.s < 995 && p.lateral > 0)).toBe(false);
});
