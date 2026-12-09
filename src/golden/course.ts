import { COURSE_IDS, DEFAULT_COURSE_ID } from '../track/courses';
import type { GoldenSet } from './store';

/**
 * Which course's goldens `golden:update` and `golden:repin` work on: GOLDEN_COURSE, the default
 * course (the slice) when it is not set. An id that is not a course is an error, not a default.
 */
export function courseFromEnv(env: NodeJS.ProcessEnv = process.env): GoldenSet {
  const named = env.GOLDEN_COURSE;
  if (named === undefined || named === '') return DEFAULT_COURSE_ID;
  if (!(COURSE_IDS as readonly string[]).includes(named)) {
    throw new Error(`GOLDEN_COURSE "${named}" is not a course (one of ${COURSE_IDS.join(', ')})`);
  }
  if (named === 'berkeley' || named === 'pescadero') {
    throw new Error(`GOLDEN_COURSE "${named}" has no goldens yet: none is recorded for it`);
  }
  return named as GoldenSet;
}

/**
 * The course `golden:update` records. The slice is the safety net and its traces are never
 * re-recorded: it is compared (`npm run test:race`) or re-pinned by manifest only
 * (`npm run golden:repin`). So a bare `golden:update` is refused rather than defaulting to it.
 */
export function updateCourseFromEnv(env: NodeJS.ProcessEnv = process.env): GoldenSet {
  const course = courseFromEnv(env);
  if (course === DEFAULT_COURSE_ID) {
    throw new Error(
      `the ${DEFAULT_COURSE_ID} goldens are never re-recorded: compare them (npm run test:race), or re-pin the manifest after an exact comparison (npm run golden:repin). Name another course with GOLDEN_COURSE to record it.`,
    );
  }
  return course;
}
