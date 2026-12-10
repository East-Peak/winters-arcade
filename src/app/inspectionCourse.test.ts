import { expect, it, vi } from 'vitest';
import { resolveInspectionCourse } from './inspectionCourse';
import { draftShape } from '../test/courseShapes';
import { buildCompiledCourse } from '../track/courses/compiled';
import {
  courseDefinition,
  courseRoad,
  loadTrack,
  lapChoices,
  COURSE_IDS,
  PICKER_ORDER,
} from '../track/courses';

it.each([
  { query: 'course=unreleased', dev: false, allowed: false },
  { query: 'fly&course=unreleased', dev: false, allowed: true },
  { query: 'course=unreleased', dev: true, allowed: true },
])('gates $query with dev=$dev', async ({ query, dev, allowed }) => {
  const { game, road } = draftShape('criterium');
  const data = buildCompiledCourse('unreleased', { ...game, laps: 10 }, road);
  const load = vi.fn(async () => data);
  const selected = await resolveInspectionCourse(new URLSearchParams(query), dev, 'winters', load);
  expect(selected).toBe(allowed ? 'unreleased' : 'winters');
  expect(load).toHaveBeenCalledTimes(allowed ? 1 : 0);
  if (allowed) {
    expect(courseDefinition(selected)).toEqual(data.course);
    expect(courseRoad(selected)).toEqual(road.points);
    expect(loadTrack(selected).length).toBe(game.geometry!.length);
    expect(lapChoices(selected)).toContain(10);
  }
  expect(COURSE_IDS).not.toContain('unreleased');
  expect(PICKER_ORDER).not.toContain('unreleased');
});

it.each(['missing', 'rejected'])('falls back with a note for %s output', async (reason) => {
  const note = vi.fn();
  const load = vi.fn(async () => {
    if (reason === 'rejected') throw new Error('bad output');
    return undefined;
  });
  expect(
    await resolveInspectionCourse(
      new URLSearchParams('fly&course=absent'),
      false,
      'berkeley',
      load,
      note,
    ),
  ).toBe('berkeley');
  expect(note).toHaveBeenCalledTimes(1);
});

it('uses shipped definitions and the Berkeley folder alias without loading draft data', async () => {
  const load = vi.fn();
  expect(
    await resolveInspectionCourse(
      new URLSearchParams('fly&course=berkeley-hills'),
      false,
      'winters',
      load,
    ),
  ).toBe('berkeley');
  expect(load).not.toHaveBeenCalled();
});

it('lists merged outputs without loading their JSON and uses shipped aliases', async () => {
  const { inspectableCourseIds } = await import('./inspectionCourse');
  const ids = await inspectableCourseIds();
  expect(ids).toEqual(expect.arrayContaining(['slice', 'winters', 'berkeley', 'pescadero']));
  expect(ids).not.toContain('berkeley-hills');
});

it('keeps the fly HUD usable if the lazy catalog chunk fails', async () => {
  const { inspectableCourseIds } = await import('./inspectionCourse');
  const note = vi.fn();
  const ids = await inspectableCourseIds(async () => {
    throw new Error('offline');
  }, note);
  expect(ids).toEqual(COURSE_IDS);
  expect(note).toHaveBeenCalledTimes(1);
});

it('registers a default city look when the requested course has no summary or sheet', async () => {
  const { registeredLook, defaultScenery } = await import('../render/defaultLook');
  const { game, road } = draftShape('criterium');
  const data = buildCompiledCourse('no-sheet-crit', game, road);
  expect(
    await resolveInspectionCourse(
      new URLSearchParams('fly&course=no-sheet-crit'),
      false,
      'winters',
      async () => data,
    ),
  ).toBe('no-sheet-crit');
  expect(registeredLook('no-sheet-crit')).toMatchObject({
    biome: 'city-streets',
    season: 'unknown',
  });
  expect(defaultScenery(data.course)!.zones.at(-1)!.to).toBe(game.sectors.at(-1)!.gameEnd);
});

it('uses inspection lap defaults unless a valid URL override is supplied', async () => {
  const { inspectionLaps } = await import('./inspectionCourse');
  for (const shape of ['criterium', 'out-and-back', 'point-to-point'] as const) {
    const { game, road } = draftShape(shape);
    const id = `lap-default-${shape}`;
    await resolveInspectionCourse(
      new URLSearchParams(`fly&course=${id}`),
      false,
      'winters',
      async () => buildCompiledCourse(id, game, road),
    );
    expect(inspectionLaps(id, null)).toBe(shape === 'criterium' ? 3 : 1);
    expect(inspectionLaps(id, 2)).toBe(shape === 'criterium' ? 2 : 1);
    expect(inspectionLaps(id, 99)).toBe(shape === 'criterium' ? 3 : 1);
  }
});
