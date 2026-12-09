import { expect, it } from 'vitest';
import { releasedCalendarCourse } from './releases';
it('releases by the compiled folder id in one explicit list', () => {
  expect(releasedCalendarCourse({ courseId: null, ringId: 'cantua-creek' }, [])).toBeNull();
  expect(releasedCalendarCourse({ courseId: null, ringId: 'cantua-creek' }, ['cantua-creek'])).toBe(
    'cantua-creek',
  );
  expect(
    releasedCalendarCourse({ courseId: 'berkeley', ringId: 'berkeley-hills' }, ['berkeley']),
  ).toBe('berkeley');
});

import { registerCompiledCourse } from '../track/courses';
import { buildCompiledCourse } from '../track/courses/compiled';
import { draftShape } from '../test/courseShapes';
import { createPicker, courseOptions } from './picker';
import { calendar } from './calendar';

it('derives picker options from a newly released compiled course', () => {
  const { game, road } = draftShape('criterium');
  registerCompiledCourse(buildCompiledCourse('new-crit', { ...game, laps: 10 }, road));
  const race = { ...calendar[0]!, courseId: 'new-crit' };
  expect(() => createPicker([race])).not.toThrow();
  expect(courseOptions(race)).toEqual([
    { variant: null, courseId: 'new-crit', laps: [1, 2, 3, 10], defaultLaps: 10 },
  ]);
});
