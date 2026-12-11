import { tutorialSnapshot } from './inspection';
import { alongside, centerLine, LINE_END_CLEARANCE } from './centerLine';
import { createRace, results, stepRace } from '../game/race';
import { fieldPlan } from '../game/field';
import { rosterFor } from '../game/roster';
import { CALM, type Wind } from '../sim';
import { NO_WILD, type Wild } from '../track/wild';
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
  let source: Track;
  let wind: Wind = CALM;
  let wild: Wild = NO_WILD;
  let seed = 0;
  let pending: 'acknowledge' | 'skip' | null = null;
  const lesson = () => LESSONS.find((l) => l.id === (state?.id ?? initial)) ?? LESSONS[0]!;
  function setup(): Race {
    track =
      lesson().id === 'graduation'
        ? { ...source, course: { ...source.course, laps: 3 } }
        : trainingTrack({ ...source, course: { ...source.course, laps: 1 } });
    let race =
      lesson().id === 'graduation'
        ? createRace(track, rosterFor(track.course, fieldPlan(12)), wind, wild, { seed })
        : setupLesson(track, lesson(), seed);
    if (lesson().id === 'center-line') race = alongside(race);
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
      ...(progress.get().graduation && { graduation: progress.get().graduation }),
      ...(state.id === 'graduation' &&
        state.memory.finishPlace !== undefined && {
          graduation: { place: state.memory.finishPlace, time: state.memory.finishTime! },
        }),
    });
  }
  return {
    get state() {
      return state;
    },
    inspect(race: Race) {
      return tutorialSnapshot(state, race, track);
    },
    reset(
      nextSource: Track,
      nextSeed: number,
      nextWind: Wind = CALM,
      nextWild: Wild = NO_WILD,
    ): Race {
      source = nextSource;
      wind = nextWind;
      wild = nextWild;
      seed = nextSeed;
      pending = null;
      const race = setup();
      save();
      return race;
    },
    /** Frozen inspection cards: no simulation tick, command, or persistence side effect. */
    inspectCard(card: number) {
      pending = null;
      state = {
        ...state,
        phase: 'card',
        card: Math.max(0, Math.min(lesson().cards.length - 1, Math.floor(card))),
      };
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
      if (state.phase === 'demo') {
        const next = alongside(stepTraining(race, control, track, true), 1);
        if (next.riders[1]!.s > centerLine(track)!.to + LINE_END_CLEARANCE) {
          const reset = setup();
          state = { ...state, card: 1 };
          return reset;
        }
        return next;
      }
      if (state.phase !== 'live' && state.phase !== 'nice') return race;
      let next =
        state.phase === 'nice'
          ? { ...race, time: race.time + GAME.dt, events: [] }
          : state.id === 'graduation'
            ? stepRace(race, control, track)
            : stepTraining(race, control, track, false, state.id === 'sprint');
      if (state.id === 'center-line') next = alongside(next);
      const before = state;
      let observation = observe(next, track, control.steer, race);
      if (next.phase === 'finished' && state.phase === 'live') {
        const player = results(next, track).find((r) => r.isPlayer)!;
        observation = { ...observation, place: player.place, finishTime: player.totalTime };
      }
      state = tickLesson(LESSONS, state, observation);
      if (state.phase !== before.phase || state.id !== before.id) save();
      if (state.id !== before.id) return setup();
      if (state.id === 'sprint' && state.phase === 'live' && next.phase === 'finished') {
        // Another attempt at the next line, without replaying cards or losing the lesson.
        track = { ...track, course: { ...track.course, laps: track.course.laps + 1 } };
        return {
          ...next,
          phase: 'racing',
          events: [],
          riders: next.riders.map((r) => ({ ...r, finishTime: null })),
        };
      }
      return next.phase !== 'racing' && state.id !== 'graduation'
        ? { ...next, phase: 'racing', events: [] }
        : next;
    },
  };
}
