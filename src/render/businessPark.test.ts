import { planDetail } from './groundDetail';
import { createTerrainField } from './terrainField';
import { pieces } from '../track/course';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerCourseLook, urbanStyle, defaultScenery } from './defaultLook';
import { planUrban, roadClear, boxesOverlap } from './urbanPlan';
import { toWorld } from '../track/query';

const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
const ids = [
  'early-birds',
  'golden-state-circuit-race',
  'golden-state-criterium',
  'dash-for-cash',
  'shea-center-criterium',
  'uc-davis-flatlands-circuit',
];
it.each(ids)('%s has daylight grounds and visible, road-clear campus blocks', (id) => {
  const game = read(id, 'game');
  const track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
  registerCourseLook(id, read(id, 'look'));
  const style = urbanStyle(track.course);
  const campus = read(id, 'look').biome === 'business-park';
  const plan = planUrban(track, style, game.corners);
  expect(style).toBe(id === 'uc-davis-flatlands-circuit' ? 'airport-flat-open' : 'business-park');
  expect(plan.buildings.length).toBeGreaterThan(2);
  expect(
    defaultScenery(track.course)!.zones.every(
      (z) => !['parkingPaving', 'cityPaving'].includes(z.recipe.ground),
    ),
  ).toBe(true);
  expect(plan.placements.some((p) => p.prop === 'lampPost')).toBe(campus);
  if (campus) {
    const lots = plan.placements.filter((p) => p.prop === 'officeParking');
    expect(lots.length).toBeGreaterThan(0);
    for (const p of lots) expect(roadClear(track, { ...p, hx: 15, hz: 4 }, 0.3)).toBe(true);
  }
  expect(plan.placements.filter((p) => p.prop === 'yardTree').length).toBeGreaterThan(4);
  for (const p of plan.buildings) {
    expect(roadClear(track, p, 1)).toBe(true);
    expect(Math.abs(p.lateral)).toBeLessThanOrEqual(campus ? 40 : 30);
    for (const q of plan.buildings) if (p !== q) expect(boxesOverlap(p, q)).toBe(false);
  }
  if (style === 'airport-flat-open') expect(plan.buildings.length).toBeLessThan(12);
  const distance = (a: number, b: number) => {
    const d = Math.abs(a - b) % track.length;
    return Math.min(d, track.length - d);
  };
  for (const p of plan.placements.filter((p) => p.prop === 'crowdBarrier')) {
    const finish = pieces(track.course, 'finish')[0]!.at;
    expect(
      distance(p.s, finish) < 65 ||
        game.corners.some(
          (c: { gameM: number; turnDeg: number }) =>
            distance(p.s, c.gameM) < 20 && Math.sign(p.lateral) === -Math.sign(c.turnDeg),
        ),
    ).toBe(true);
  }
  if (id === 'golden-state-circuit-race') {
    const detail = planDetail(
      {
        track,
        field: createTerrainField(track),
        table: defaultScenery(track.course)!,
        strips: [],
        clear: () => false,
      },
      1400,
      1600,
    );
    expect(detail.tufts).toHaveLength(0);
    expect(detail.flowers).toHaveLength(0);
    expect(detail.verges).toHaveLength(0);
    const eye = toWorld(track, 1500, 0);
    expect(
      plan.buildings.filter((p) => Math.hypot(p.x - eye.x, p.z - eye.z) < 160).length,
    ).toBeGreaterThanOrEqual(2);
  }
});

it('keeps dry-season campus lawns mown instead of generating farm furrows', () => {
  const id = 'golden-state-circuit-race';
  const track = buildCompiledCourse(id, read(id, 'game'), read(id, 'road')).build(1);
  registerCourseLook(id, { ...read(id, 'look'), season: 'gold' });
  const detail = planDetail(
    {
      track,
      field: createTerrainField(track),
      table: defaultScenery(track.course)!,
      strips: [],
      clear: () => false,
    },
    1400,
    1600,
  );
  expect(Object.values(detail).every((items) => items.length === 0)).toBe(true);
});
