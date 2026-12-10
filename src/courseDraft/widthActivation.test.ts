import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import { activateWidth } from './widthActivation';
import { roadWidthAt } from '../track/roadWidth';
import type { WidthSource } from './roadWidth';
const dir = new URL('../../courses-src/cats-hill-classic/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, dir), 'utf8');
const game = JSON.parse(read('out/game.json')) as CompiledGame;
const compiled = buildCompiledCourse('cats-hill-classic', game, JSON.parse(read('out/road.json')));
const source = JSON.parse(read('width.json')) as WidthSource;
it('activates validated Cats estimates without changing course or centerline', async () => {
  const active = await activateWidth(
    compiled,
    game.inputs,
    read('course.json'),
    read('route.gpx'),
    source,
  );
  expect(roadWidthAt(active.build(1), 0).width).toBe(10);
  expect(active.course).toBe(compiled.course);
  expect(active.build(1).samples).toEqual(compiled.build(1).samples);
});
it('uses neutral ten meters only for criteriums without evidence', async () => {
  const active = await activateWidth(compiled, game.inputs, read('course.json'), read('route.gpx'));
  expect(roadWidthAt(active.build(1), 650).width).toBe(10);
  const ordinary = { ...compiled, course: { ...compiled.course, kind: 'road' as const } };
  expect(await activateWidth(ordinary, game.inputs, '', '')).toBe(ordinary);
});
it('rejects stale compiled inputs and stale measured layers', async () => {
  await expect(
    activateWidth(compiled, game.inputs, read('course.json') + ' ', read('route.gpx'), source),
  ).rejects.toThrow(/compiled/);
  await expect(
    activateWidth(compiled, game.inputs, read('course.json'), read('route.gpx'), {
      ...source,
      route: { ...source.route, frameSha256: 'a'.repeat(64) },
    }),
  ).rejects.toThrow(/frame/);
});

it('activates all 22 compiled criteriums, retaining road races without a profile', async () => {
  const { compiledRegistry } = await import('../track/courses/catalog');
  let count = 0;
  for (const id of compiledRegistry.ids) {
    const course = (await compiledRegistry.load(id))!;
    if (course.course.kind === 'criterium') {
      count++;
      const t = course.build(1);
      expect(t.widthProfile).toBeDefined();
      if (id !== 'cats-hill-classic') expect(roadWidthAt(t, 100).width).toBe(10);
    } else expect(course.build(1).widthProfile).toBeUndefined();
  }
  expect(count).toBe(22);
});
