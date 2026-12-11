import { planRoadside } from './roadside';
import { createTerrainField } from './terrainField';
import { buildRoad } from './roadMesh';
import { Mesh } from 'three';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { courseDefinition, loadTrack } from '../track/courses';
import { registerCourseLook, defaultScenery, defaultWater } from './defaultLook';
import { sceneryFor } from './sceneryRecipes';
import { atmosphereAt } from './pescaderoLook';
import { planLakes } from './lakes';
import type { CourseDefinition } from '../track/course';
const sheet = JSON.parse(readFileSync('courses-src/berkeley-hills/out/sheet.json', 'utf8'));
const preview = (): CourseDefinition => ({
  ...courseDefinition('berkeley'),
  id: 'preview' as CourseDefinition['id'],
});

describe('render-only default adapter', () => {
  it.each(['winters', 'slice', 'berkeley', 'pescadero'] as const)(
    'preserves the shipped %s look even if registered',
    (id) => {
      const course = courseDefinition(id);
      const track = loadTrack(id);
      const field = createTerrainField(track);
      const plan = () => JSON.stringify(planRoadside(track, field, sceneryFor(course), 1.5));
      const road = () =>
        buildRoad(track, []).children.map((child) =>
          Array.from((child as Mesh).geometry.getAttribute('position').array),
        );
      const before = {
        plan: plan(),
        road: road(),
        zones: sceneryFor(course),
        air: atmosphereAt(course, 2500),
        water: planLakes(loadTrack(id)),
      };
      registerCourseLook(id, sheet, { kind: 'criterium' });
      expect({
        plan: plan(),
        road: road(),
        zones: sceneryFor(course),
        air: atmosphereAt(course, 2500),
        water: planLakes(loadTrack(id)),
      }).toEqual(before);
      expect(defaultScenery(course)).toBeUndefined();
    },
  );
  it('wires zones and atmosphere without changing the course', () => {
    const course = preview();
    const before = JSON.stringify(course);
    registerCourseLook('preview', sheet, { kind: 'criterium' });
    const table = sceneryFor(course);
    expect(table).toEqual(defaultScenery(course));
    expect(table.zones.every((z) => z.recipe.ground === 'cityPaving')).toBe(true);
    expect(table.zones[0]!.recipe.roadside).toEqual([]);
    expect(table.zones[0]!.recipe.trees.density).toBe(0);
    expect(atmosphereAt(course, 0).sun).toBeLessThan(1);
    expect(JSON.stringify(course)).toBe(before);
  });
  it('maps real distance through each sector, and preserves separate water spans', () => {
    const course = preview();
    registerCourseLook('preview', sheet, {});
    const table = defaultScenery(course)!;
    expect(table.zones[0]!.from).toBe(0);
    expect(table.zones.at(-1)!.to).toBe(course.sectors.at(-1)!.gameEnd);
    expect(table.zones.every((z, i) => i === 0 || z.from === table.zones[i - 1]!.to)).toBe(true);
    const water = defaultWater(course);
    expect(water.length).toBeGreaterThan(1);
    expect(water.every((w) => w.to > w.from && w.shore.length === 3)).toBe(true);
  });
});

it('accepts the compact look directly and uses a neutral ground for unknown season', async () => {
  const { lookForCourse } = await import('./courseLook');
  const { registeredLook } = await import('./defaultLook');
  const look = lookForCourse('preview', undefined, {});
  registerCourseLook('preview', look);
  expect(registeredLook('preview')).toEqual(look);
  expect(defaultScenery(preview())!.zones[0]!.recipe.ground).toBe('hayGrain');
});

it('retains the three-argument fallback when both survey inputs are absent', async () => {
  const { registeredLook } = await import('./defaultLook');
  registerCourseLook('empty-survey', undefined, undefined);
  expect(registeredLook('empty-survey')).toMatchObject({
    biome: 'dry-foothill-oak',
    season: 'unknown',
  });
});

it('maps continuously through a sub-meter sector fragment and clamps at route ends', async () => {
  const { gameAt } = await import('./defaultLook');
  const base = preview();
  const sectors = [
    { ...base.sectors[0]!, realStartM: 0, realEndM: 10, gameStart: 0, gameEnd: 9 },
    { ...base.sectors[0]!, realStartM: 10, realEndM: 10.745, gameStart: 9, gameEnd: 9.7 },
    { ...base.sectors[0]!, realStartM: 10.745, realEndM: 20, gameStart: 9.7, gameEnd: 19 },
  ];
  const course = { ...base, sectors };
  expect(gameAt(course, 10.3725)).toBeCloseTo(9.35, 10);
  for (const s of sectors) {
    expect(gameAt(course, s.realEndM - 1e-9)).toBeCloseTo(s.gameEnd, 7);
    expect(gameAt(course, s.realEndM)).toBe(s.gameEnd);
  }
  expect(gameAt(course, -1)).toBe(0);
  expect(gameAt(course, 21)).toBe(19);
});
