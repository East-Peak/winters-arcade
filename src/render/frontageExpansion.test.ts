import { urbanStyle } from './defaultLook';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FRONTAGE_COURSES } from './frontageLook';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerInspectionLook } from '../app/inspectionLook';
import { registeredLook } from './defaultLook';
import { planFrontage } from './frontagePlan';
import { boxesOverlap, roadClear } from './urbanPlan';
const ids = [
  'cal-aggie-criterium',
  'sgw-land-park-criterium',
  'winters-criterium',
  'early-birds',
  'helen-pool-fourth-of-july-criterium',
  'nevada-city',
  'oakland-grand-prix',
  'sand-city-criterium',
  'pine-flat',
];
it.each(ids)(
  'loads measured runs and reserves deterministic scenery: %s',
  async (id) => {
    expect(FRONTAGE_COURSES).toContain(id);
    const read = (f: string) => JSON.parse(readFileSync(`courses-src/${id}/out/${f}.json`, 'utf8'));
    const game = read('game'),
      compiled = buildCompiledCourse(id, game, read('road'));
    await registerInspectionLook(compiled);
    const data = registeredLook(id)!.frontage!;
    expect(data.runs).toEqual(read('sheet').character.runs);
    const track = compiled.build(1),
      plan = planFrontage(track, data, urbanStyle(track.course), game.corners);
    expect(plan).toEqual(planFrontage(track, data, urbanStyle(track.course), game.corners));
    for (const [i, p] of plan.occupied.entries()) {
      if (p.prop !== 'archPost') expect(roadClear(track, p), p.prop).toBe(true);
      for (const q of plan.occupied.slice(i + 1))
        expect(boxesOverlap(p, q), `${p.prop}/${q.prop}`).toBe(false);
    }
    if (id === 'cal-aggie-criterium' || id === 'sgw-land-park-criterium') {
      expect(data.runs.every((r) => r.class === 'school/park/green')).toBe(true);
      expect(plan.placements.filter((p) => p.prop === 'parkLawn').length).toBeGreaterThan(20);
      expect(plan.placements.some((p) => p.prop === 'parkPond' || p.prop === 'parkField')).toBe(
        true,
      );
      expect(plan.placements.some((p) => /store|office|residential|curbCar/i.test(p.prop))).toBe(
        false,
      );
    }
    console.log(
      id,
      Object.fromEntries(
        [...new Set(plan.placements.map((p) => p.prop))].map((prop) => [
          prop,
          plan.placements.filter((p) => p.prop === prop).length,
        ]),
      ),
    );
  },
  20000,
);
it('gives Winters industrial spans warehouse doors rather than office blocks', async () => {
  const id = 'winters-criterium';
  const read = (f: string) => JSON.parse(readFileSync(`courses-src/${id}/out/${f}.json`, 'utf8'));
  const game = read('game'),
    compiled = buildCompiledCourse(id, game, read('road'));
  await registerInspectionLook(compiled);
  const track = compiled.build(1),
    data = registeredLook(id)!.frontage!;
  const plan = planFrontage(track, data, urbanStyle(track.course), game.corners);
  expect(plan.placements.some((p) => p.building?.frontage === 'industrial/warehouse')).toBe(true);
  const { frontageAt } = await import('./frontageLook');
  const { realAt } = await import('./frontagePlan');
  expect(
    plan.placements.filter(
      (p) =>
        p.prop === 'officeBlock' &&
        frontageAt(data, realAt(track, p.s), p.lateral) === 'industrial/warehouse',
    ),
  ).toHaveLength(0);
});
it('shares building objects with placements for terrain grounding', async () => {
  const id = 'winters-criterium',
    read = (f: string) => JSON.parse(readFileSync(`courses-src/${id}/out/${f}.json`, 'utf8'));
  const game = read('game'),
    compiled = buildCompiledCourse(id, game, read('road'));
  await registerInspectionLook(compiled);
  const plan = planFrontage(
    compiled.build(1),
    registeredLook(id)!.frontage!,
    'city-streets',
    game.corners,
  );
  for (const b of plan.buildings) expect(plan.placements.includes(b)).toBe(true);
});
