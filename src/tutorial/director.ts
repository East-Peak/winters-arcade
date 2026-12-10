/** Pure training script. Time comes only from the fixed-step race clock. */
export interface Observation {
  readonly time: number;
  readonly onWheel: boolean;
  readonly legs: number;
  readonly pushing: boolean;
  readonly easing: boolean;
  readonly place: number;
  readonly s: number;
  readonly corner: number;
  readonly racing: boolean;
}
export type Memory = Readonly<Record<string, number>>;
export interface Objective {
  readonly progress: number;
  readonly memory: Memory;
  readonly done?: boolean;
  readonly retry?: boolean;
}
export interface Lesson {
  readonly id: string;
  readonly goal: 'line' | 'draft' | 'wind' | 'move-up';
  readonly setup: { readonly position: 'wheel' | 'front' | 'back'; readonly legs: number };
  readonly highlight: 'draft' | 'legs' | 'place';
  readonly hintAfter: number;
  readonly timeout: number;
  objective(state: LessonState, observation: Observation, dt: number): Objective;
}
export interface LessonState {
  readonly id: string;
  readonly phase: 'card' | 'live' | 'nice' | 'retry' | 'done';
  readonly since: number;
  readonly last: number;
  readonly initial: Observation;
  readonly memory: Memory;
  readonly progress: number;
  readonly hint: boolean;
  readonly completed: readonly string[];
  readonly skipped: readonly string[];
}
export const LESSONS: readonly Lesson[] = [
  {
    id: 'line',
    goal: 'line',
    setup: { position: 'wheel', legs: 0.7 },
    highlight: 'draft',
    hintAfter: 12,
    timeout: 75,
    objective: (s, o, dt) => {
      const held = o.onWheel ? (s.memory.held ?? 0) + dt : 0;
      return { memory: { held }, progress: held / 10, done: held >= 10 - 1e-8 };
    },
  },
  {
    id: 'draft',
    goal: 'draft',
    setup: { position: 'wheel', legs: 0.6 },
    highlight: 'legs',
    hintAfter: 12,
    timeout: 90,
    objective: (s, o) => {
      const gain =
        o.onWheel && !o.pushing && !o.easing
          ? Math.max(0, o.legs - (s.memory.legs ?? s.initial.legs))
          : 0;
      const recovered = (s.memory.recovered ?? 0) + gain;
      const deficit = Math.max(0.01, 1 - s.initial.legs);
      return {
        memory: { legs: o.legs, recovered },
        progress: recovered / deficit,
        retry: o.legs >= 1 - 1e-8 && recovered < deficit - 1e-8,
        done: o.onWheel && o.legs >= 1 - 1e-8 && recovered >= deficit - 1e-8,
      };
    },
  },
  {
    id: 'wind',
    goal: 'wind',
    setup: { position: 'front', legs: 1 },
    highlight: 'legs',
    hintAfter: 10,
    timeout: 75,
    objective: (s, o, dt) => {
      const held = o.place === 1 && !o.onWheel && o.pushing ? (s.memory.held ?? 0) + dt : 0;
      const pulled = s.memory.pulled === 1 || (held >= 8 - 1e-8 && o.legs < s.initial.legs - 0.01);
      return {
        memory: { held, pulled: Number(pulled) },
        progress: pulled ? 0.9 : held / 10,
        done: pulled && o.place > 1 && o.onWheel,
      };
    },
  },
  {
    id: 'move-up',
    goal: 'move-up',
    setup: { position: 'back', legs: 1 },
    highlight: 'place',
    hintAfter: 8,
    timeout: 50,
    objective: (s, o) => ({
      memory: {},
      progress: (s.initial.place - o.place) / Math.max(1, s.initial.place - 3),
      retry: o.s >= s.initial.corner,
      done: s.initial.place === 6 && o.place <= 3 && o.s < s.initial.corner,
    }),
  },
];

export function beginLesson(script: readonly Lesson[], id: string, o: Observation): LessonState {
  const lesson = script.find((l) => l.id === id) ?? script[0];
  if (!lesson) throw new Error('A tutorial needs a lesson');
  return {
    id: lesson.id,
    phase: 'card',
    since: o.time,
    last: o.time,
    initial: o,
    memory: {},
    progress: 0,
    hint: false,
    completed: [],
    skipped: [],
  };
}
function next(
  script: readonly Lesson[],
  s: LessonState,
  o: Observation,
  skipped: boolean,
): LessonState {
  const following = script[script.findIndex((l) => l.id === s.id) + 1];
  const completed = skipped ? s.completed : [...new Set([...s.completed, s.id])];
  const skips = skipped
    ? [...new Set([...s.skipped, s.id])]
    : s.skipped.filter((id) => id !== s.id);
  return {
    ...(following ? beginLesson(script, following.id, o) : { ...s, phase: 'done' as const }),
    completed,
    skipped: skips,
  };
}
/** Enter/tap starts a goal card, retries a miss, or explicitly skips a live lesson. */
export function advanceLesson(
  script: readonly Lesson[],
  s: LessonState,
  o: Observation,
): LessonState {
  if (s.phase === 'live') return next(script, s, o, true);
  if (s.phase === 'card' || s.phase === 'retry')
    return {
      ...s,
      phase: 'live',
      since: o.time,
      last: o.time,
      initial: o,
      memory: {},
      progress: 0,
      hint: false,
    };
  return s;
}
export function tickLesson(script: readonly Lesson[], s: LessonState, o: Observation): LessonState {
  if (!Number.isFinite(o.time) || o.time <= s.last) return s;
  if (s.phase === 'nice') return o.time - s.since >= 1.2 - 1e-8 ? next(script, s, o, false) : s;
  if (s.phase !== 'live') return s;
  const lesson = script.find((l) => l.id === s.id)!;
  const result = lesson.objective(s, o, o.time - s.last);
  const retry = result.retry || !o.racing || o.time - s.since >= lesson.timeout;
  return {
    ...s,
    last: o.time,
    memory: result.memory,
    progress: Math.max(0, Math.min(1, result.progress)),
    hint: o.time - s.since >= lesson.hintAfter,
    phase: retry ? 'retry' : result.done ? 'nice' : 'live',
    since: result.done && !retry ? o.time : s.since,
  };
}
