import type { CourseId } from '../track/course';
import { courseRoad } from '../track/courses';
import { courseRing, type CourseRing } from './courseRing';

/** Outline data kept outside course definitions so race fingerprints stay unchanged. */
export function ringFor(id: CourseId): CourseRing {
  return courseRing(courseRoad(id));
}
