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
    expect(loadTrack(selected).length).toBe(1100);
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
