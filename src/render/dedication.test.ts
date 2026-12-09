import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCompiledCourse } from '../track/courses/compiled';
import { loadTrack } from '../track/courses';
import { planDedication } from './dedication';
import { roadClear } from './urbanPlan';
import { pieces } from '../track/course';
import { PROP_LIBRARY } from './props/index';

const read = (file: string) =>
  JSON.parse(readFileSync(`courses-src/regalado/out/${file}.json`, 'utf8'));
it('places one low memorial beside the compiled finish, clear of the whole road', () => {
  const track = buildCompiledCourse('regalado', read('game'), read('road')).build(1);
  const p = planDedication(track)!;
  expect(p).toBeDefined();
  expect(p.s).toBeCloseTo(pieces(track.course, 'finish')[0]!.at);
  expect(roadClear(track, { ...p, hx: 2, hz: 0.6 }, 1)).toBe(true);
  expect(PROP_LIBRARY.find((s) => s.id === p.prop)?.size[1]).toBeLessThanOrEqual(1.2);
});
it.each(['winters', 'slice', 'berkeley', 'pescadero'])('adds no memorial to %s', (id) => {
  expect(planDedication(loadTrack(id))).toBeUndefined();
});
