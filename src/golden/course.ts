import { COURSE_IDS, DEFAULT_COURSE_ID } from '../track/courses';
import type { CourseId } from '../track/course';

/**
 * Which course's goldens `golden:update` and `golden:repin` work on: GOLDEN_COURSE, the default
 * course (the slice) when it is not set. An id that is not a course is an error, not a default.
 */
export function courseFromEnv(env: NodeJS.ProcessEnv = process.env): CourseId {
  const named = env.GOLDEN_COURSE;
  if (named === undefined || named === '') return DEFAULT_COURSE_ID;
  if (!(COURSE_IDS as readonly string[]).includes(named)) {
    throw new Error(`GOLDEN_COURSE "${named}" is not a course (one of ${COURSE_IDS.join(', ')})`);
  }
  return named as CourseId;
}
