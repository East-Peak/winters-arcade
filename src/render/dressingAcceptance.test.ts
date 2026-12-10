import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { planFrontage } from './frontagePlan';
import { dressingBox } from './dressingPlan';
import { assertCriticalAnchors } from './placementLedger';
import type { CourseDressing } from './courseDressing';
const read = (f: string) =>
  JSON.parse(readFileSync(`courses-src/cats-hill-classic/out/${f}.json`, 'utf8'));
const track = buildCompiledCourse('cats-hill-classic', read('game'), read('road')).build(1);
const critical = {
  id: 'important',
  stretch: 'lower',
  prop: 'dressingFlag',
  atM: 100,
  side: 1 as const,
  lateral: 10,
  critical: true,
};
const data: CourseDressing = {
  id: track.course.id,
  stretches: [],
  fixtures: [{ ...critical, id: 'filler', critical: false }, critical],
};
it('reserves critical anchors before filler and retains every rejection and per-stretch count', () => {
  const plan = planFrontage(
    track,
    { ...read('frontage'), buildings: [], runs: [] },
    undefined,
    [],
    1,
    [],
    data,
  );
  expect(plan.ledger.entries.filter((e) => e.anchor)).toMatchObject([
    { anchor: 'important', reason: 'retained' },
    { anchor: 'filler', reason: 'occupied' },
  ]);
  expect(plan.ledger.counts().find((c) => c.stretch === 'lower')).toMatchObject({
    attempted: 2,
    retained: 1,
    rejected: 1,
  });
  expect(() => assertCriticalAnchors(plan.ledger)).not.toThrow();
});
it('fails course acceptance when a critical anchor hits fixed occupancy or the road', () => {
  const occupied = dressingBox(track, 'dressingFlag', 100, 1, 10);
  const blocked = planFrontage(
    track,
    { ...read('frontage'), buildings: [], runs: [] },
    undefined,
    [],
    1,
    [occupied],
    data,
  );
  expect(() => assertCriticalAnchors(blocked.ledger)).toThrow(/important.*occupied/);
  const onRoad = { ...data, fixtures: [{ ...critical, lateral: 0 }] };
  const plan = planFrontage(
    track,
    { ...read('frontage'), buildings: [], runs: [] },
    undefined,
    [],
    1,
    [],
    onRoad,
  );
  expect(() => assertCriticalAnchors(plan.ledger)).toThrow(/important.*road/);
});
it('accepts all required Cats Hill anchors in the actual frontage plan', () => {
  const plan = planFrontage(track, read('frontage'), 'city-streets');
  expect(plan.ledger.entries.some((e) => e.critical)).toBe(true);
  assertCriticalAnchors(plan.ledger);
});

it('cannot evict a fixed mapped facility to make a critical anchor pass', () => {
  const mapped = {
    ...read('frontage'),
    runs: [{ side: 'right', fromM: 0, toM: track.length, class: 'school/park/green' }],
    buildings: [
      {
        id: 'fixed',
        atM: 100,
        lateral: 10,
        yaw: 0,
        width: 3,
        depth: 3,
        height: 1,
        class: 'school/park/green',
        facility: 'parkField',
      },
    ],
  };
  const plan = planFrontage(track, mapped, undefined, [], 1, [], data);
  expect(plan.buildings.some((p) => p.prop === 'parkField')).toBe(true);
  expect(() => assertCriticalAnchors(plan.ledger)).toThrow(/important.*occupied/);
});

it('checks critical anchors against the assembled world including existing race fixtures', async () => {
  const { registerInspectionLook } = await import('../app/inspectionLook');
  const { createTerrainField } = await import('./terrainField');
  const { planWorld } = await import('./worldPlan');
  const compiled = buildCompiledCourse('cats-hill-classic', read('game'), read('road'));
  await registerInspectionLook(compiled);
  const world = planWorld(track, createTerrainField(track), 4.5);
  expect(world.roadside.ledger).toBeDefined();
  assertCriticalAnchors(world.roadside.ledger!);
  const expected = read('dressing').fixtures.filter((f: { critical?: boolean }) => f.critical);
  for (const f of expected)
    expect(
      world.roadside.placements.some(
        (p) => p.prop === f.prop && p.s === f.atM && Math.sign(p.lateral) === f.side,
      ),
    ).toBe(true);
});
