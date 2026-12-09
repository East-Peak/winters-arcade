import { RELEASED_COURSE_IDS } from '../track/courses/released';

/** Calendar ids differ from folders; ringId is the existing folder mapping. */
export function releasedCalendarCourse(
  race: { courseId: string | null; ringId: string | null },
  released: readonly string[] = RELEASED_COURSE_IDS,
): string | null {
  const id = race.courseId ?? race.ringId;
  return id !== null && released.includes(id) ? id : null;
}
