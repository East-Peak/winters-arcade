import { expect, it } from 'vitest';
import { courseFromEnv, updateCourseFromEnv } from './course';

it('refuses Pescadero golden reads and updates until it has its own records', () => {
  expect(() => courseFromEnv({ GOLDEN_COURSE: 'pescadero' })).toThrow(/no goldens/);
  expect(() => updateCourseFromEnv({ GOLDEN_COURSE: 'pescadero' })).toThrow(/no goldens/);
});
