/**
 * The world a course is played in: the track, the readouts, the HUD painter, the reactions, the
 * scene and the probe all hold the course they were built for. Switching course builds a whole
 * new world, puts it in place of the old one, and lets the old one go. Nothing course-bound is
 * ever patched in place, so no part can be left on the previous course.
 */
import type { CourseId } from '../track/course';

export interface CourseBound {
  readonly courseId: CourseId;
  /** How many laps the race on it is. */
  readonly laps: number;
}

export interface CourseHooks<W extends CourseBound> {
  /** Builds every course-bound part for `id` over `laps`. Touches no page, so it can be done twice safely. */
  build(id: CourseId, laps: number): W;
  /** Puts `next` where `previous` was (nothing on the first call). */
  mount(next: W, previous: W | null): void;
  /** Lets go of a world that is no longer shown. */
  dispose(world: W): void;
}

export interface CourseSwitch<W extends CourseBound> {
  readonly current: W;
  /** The world for `id` over `laps` (one unless said): the live one if it is already that, else a new one. */
  activate(id: CourseId, laps?: number): W;
}

export function createCourseSwitch<W extends CourseBound>(
  hooks: CourseHooks<W>,
  initial: CourseId,
  initialLaps = 1,
): CourseSwitch<W> {
  let current = hooks.build(initial, initialLaps);
  hooks.mount(current, null);
  return {
    get current() {
      return current;
    },
    activate(id, laps = 1) {
      if (id === current.courseId && laps === current.laps) return current;
      const next = hooks.build(id, laps);
      const previous = current;
      hooks.mount(next, previous);
      current = next;
      hooks.dispose(previous);
      return next;
    },
  };
}
