import { LESSONS, type LessonState } from './director';
import { observe } from './race';
import type { Race } from '../game/types';
import type { Track } from '../track/types';
import { roadWidthAt } from '../track/roadWidth';

/** Detached read-only telemetry: no commands, seeks, controls, or simulation steps. */
export function tutorialSnapshot(state: LessonState, race: Race, track: Track) {
  return {
    state: {
      ...state,
      memory: { ...state.memory },
      initial: { ...state.initial },
      completed: [...state.completed],
      skipped: [...state.skipped],
    },
    lessonIds: LESSONS.map((lesson) => lesson.id),
    timeout: LESSONS.find((lesson) => lesson.id === state.id)!.timeout,
    observation: observe(race, track),
    course: track.course.id,
    laps: track.course.laps,
    length: track.length,
    widthProfile: Boolean(track.widthProfile?.knots.length),
    widthKnots: track.widthProfile?.knots.length ?? 0,
    road: roadWidthAt(track, race.riders[0]!.s),
    riders: race.riders.map((r) => ({ s: r.s, d: r.d, v: r.v, matches: r.effort.matches })),
  };
}
