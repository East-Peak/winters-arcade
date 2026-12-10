import { GAME } from '../game/config';
import type { Control, Race } from '../game/types';
import type { Track } from '../track/types';
import {
  advanceLesson,
  nextLesson,
  beginLesson,
  LESSONS,
  tickLesson,
  type LessonState,
} from './director';
import type { createProgress } from './progress';
import { observe, setupLesson, stepTraining, trainingTrack } from './race';

/** The integration boundary: a race is reset only at a lesson card or an explicit retry. */
export function createSession(initial: string, progress: ReturnType<typeof createProgress>) {
  let state: LessonState;
  let track: Track;
  let seed = 0;
  let pending: 'acknowledge' | 'skip' | null = null;
  const lesson = () => LESSONS.find((l) => l.id === (state?.id ?? initial)) ?? LESSONS[0]!;
  function setup(): Race {
    const race = setupLesson(track, lesson(), seed);
    const saved = progress.get();
    state = {
      ...beginLesson(LESSONS, lesson().id, observe(race, track)),
      completed: saved.completed,
      skipped: saved.skipped,
    };
    return race;
  }
  function save(): void {
    progress.save({
      current: state.id,
      completed: state.phase === 'nice' ? [...state.completed, state.id] : state.completed,
      skipped: state.skipped,
    });
  }
  return {
    get state() {
      return state;
    },
    reset(source: Track, nextSeed: number): Race {
      track = trainingTrack(source);
      seed = nextSeed;
      pending = null;
      const race = setup();
      save();
      return race;
    },
    command(action: 'acknowledge' | 'skip' = 'acknowledge') {
      pending ??= action;
    },
    step(race: Race, control: Control): Race {
      if (pending) {
        const action = pending;
        pending = null;
        if (state.phase === 'retry' && action !== 'skip') {
          const restarted = setup();
          save();
          return restarted;
        }
        const before = state.id;
        state =
          action === 'skip'
            ? nextLesson(LESSONS, state, observe(race, track), true)
            : advanceLesson(LESSONS, state, observe(race, track));
        save();
        if (state.id !== before) race = setup();
        return race;
      }
      if (state.phase !== 'live' && state.phase !== 'nice') return race;
      const next =
        state.phase === 'nice'
          ? { ...race, time: race.time + GAME.dt, events: [] }
          : stepTraining(race, control, track);
      const before = state;
      state = tickLesson(LESSONS, state, observe(next, track, control.steer, race));
      if (state.phase !== before.phase || state.id !== before.id) save();
      if (state.id !== before.id) return setup();
      return state.phase === 'retry' ? { ...next, phase: 'racing', events: [] } : next;
    },
  };
}
