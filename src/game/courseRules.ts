import { finishLine, lapLength, lapNumber, type CourseDefinition } from '../track/course';

/** Optional compiler metadata. Legacy definitions retain their existing road-race behavior. */
export interface CourseRules {
  /** Race-local pickup override for the leader play-test. */
  readonly leaderTakes?: 1;
  readonly shape?: 'loop' | 'out-and-back' | 'point-to-point';
  readonly kind?: 'road' | 'criterium';
}

export function courseRules(course: CourseDefinition): CourseDefinition & CourseRules {
  return course;
}

/** Closed circuits use the full road; absent metadata preserves shipped road races. */
export function hasCenterlineRule(course: CourseDefinition): boolean {
  return courseRules(course).kind !== 'criterium';
}

export function lapReadout(course: CourseDefinition, s: number): string {
  const { shape, kind } = courseRules(course);
  if (shape === 'point-to-point') return '';
  if (kind === 'criterium') {
    const left = s >= finishLine(course).at ? 0 : course.laps - lapNumber(course, s) + 1;
    return `${left} ${left === 1 ? 'LAP' : 'LAPS'} TO GO`;
  }
  return course.laps > 1 ? `LAP ${lapNumber(course, s)}/${course.laps}` : '';
}

/** One race-wide bell, at the physical leader's final-lap crossing, including the player.
 * A one-lap criterium rings on its first racing step (the rolling start is already on that lap).
 */
export function startsFinalLap(
  course: CourseDefinition,
  before: number,
  after: number,
  time: number,
): boolean {
  if (courseRules(course).kind !== 'criterium') return false;
  if (course.laps === 1) return time === 0;
  const line = finishLine(course).at - lapLength(course);
  return before < line && after >= line;
}
