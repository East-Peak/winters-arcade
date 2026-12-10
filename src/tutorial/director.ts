export type Highlight = 'steer' | 'draft' | 'legs' | 'place' | 'matches' | 'zone' | 'road';
/** Pure training script. Time comes only from the fixed-step race clock. */
export interface Observation {
  readonly lineContact?: boolean;
  readonly lineStart?: number | undefined;
  readonly offRoad?: boolean;
  readonly lineEnd?: number | undefined;
  readonly time: number;
  readonly d: number;
  readonly steer: number;
  readonly speed: number;
  readonly gained: boolean;
  readonly attack: boolean;
  readonly boosted: boolean;
  readonly onWheel: boolean;
  readonly legs: number;
  readonly pushing: boolean;
  readonly easing: boolean;
  readonly place: number;
  readonly s: number;
  readonly corner: number;
  readonly racing: boolean;
  readonly cornerId: number | null;
  readonly crashed: boolean;
  readonly finished: boolean;
  readonly finishTime: number | null;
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
  readonly goal:
    | 'line'
    | 'draft'
    | 'wind'
    | 'matches'
    | 'boost'
    | 'center-line'
    | 'move-up'
    | 'corners'
    | 'sprint'
    | 'graduation';
  readonly setup: {
    readonly position: 'wheel' | 'front' | 'back';
    readonly legs: number;
    readonly atPad?: boolean;
    readonly matches?: number;
  };
  readonly highlight: Highlight;
  readonly cards: readonly Highlight[];
  readonly hintAfter: number;
  readonly timeout: number;
  objective(state: LessonState, observation: Observation, dt: number): Objective;
}
export interface LessonState {
  readonly id: string;
  readonly phase: 'card' | 'demo' | 'live' | 'nice' | 'retry' | 'done';
  readonly card: number;
  readonly since: number;
  readonly last: number;
  readonly initial: Observation;
  readonly memory: Memory;
  readonly progress: number;
  readonly hint: boolean;
  readonly completed: readonly string[];
  readonly skipped: readonly string[];
}
function burnObjective(s: LessonState, o: Observation, zone: boolean): Objective {
  const earned = s.memory.earned === 1 || o.gained;
  const ignited = o.attack && (zone ? o.boosted : s.memory.earned === 1);
  const burned = s.memory.burned === 1 || ignited;
  const speed = ignited && s.memory.burned !== 1 ? o.speed : (s.memory.speed ?? o.speed);
  return {
    memory: { earned: Number(earned), burned: Number(burned), speed },
    progress: burned ? 0.7 : earned ? 0.4 : 0,
    done: burned && o.speed >= speed + 0.5,
  };
}
/** Only a whole, unbroken entry-to-exit interval counts, once per corner occurrence. */
function cornerObjective(s: LessonState, o: Observation): Objective {
  const previous = s.memory.corner ?? s.initial.cornerId ?? -1;
  let active = s.memory.active ?? -1;
  let count = s.memory.count ?? 0;
  let last = s.memory.lastCorner ?? -1;
  if (!o.onWheel || o.crashed) {
    active = -1;
    count = 0;
  } else if (o.cornerId !== null && previous === -1 && o.cornerId !== last) {
    active = o.cornerId;
  } else if (o.cornerId === null && active !== -1) {
    count++;
    last = active;
    active = -1;
  }
  return {
    memory: { corner: o.cornerId ?? -1, active, count, lastCorner: last },
    progress: count / 2,
    done: count >= 2,
  };
}
function finishObjective(o: Observation, topThree: boolean): Objective {
  const done = o.finished && o.finishTime !== null && (!topThree || o.place <= 3);
  return {
    memory: done ? { finishPlace: o.place, finishTime: o.finishTime! } : {},
    progress: done ? 1 : 0,
    done,
    retry: o.finished && !done,
  };
}
export const LESSONS: readonly Lesson[] = [
  {
    id: 'line',
    goal: 'line',
    setup: { position: 'wheel', legs: 0.7 },
    highlight: 'draft',
    cards: ['steer', 'draft'],
    hintAfter: 12,
    timeout: 75,
    objective: (s, o, dt) => {
      const left = s.memory.left === 1 || (o.steer < -0.1 && o.d < s.initial.d - 0.35);
      const right = s.memory.right === 1 || (o.steer > 0.1 && o.d > s.initial.d + 0.35);
      const steered = left && right;
      const held = steered && s.memory.steered === 1 && o.onWheel ? (s.memory.held ?? 0) + dt : 0;
      return {
        memory: { left: Number(left), right: Number(right), steered: Number(steered), held },
        progress: steered ? 0.3 + (0.7 * held) / 10 : (Number(left) + Number(right)) * 0.15,
        done: held >= 10 - 1e-8,
      };
    },
  },
  {
    id: 'wind',
    goal: 'wind',
    setup: { position: 'front', legs: 1 },
    highlight: 'legs',
    cards: ['legs', 'legs'],
    hintAfter: 10,
    timeout: 75,
    objective: (s, o) => {
      const drained = s.memory.drained === 1 || (o.pushing && o.legs <= 0.5);
      const low = Math.min(s.memory.low ?? s.initial.legs, o.legs);
      const recovered =
        (s.memory.recovered ?? 0) +
        (drained && o.easing ? Math.max(0, o.legs - (s.memory.legs ?? o.legs)) : 0);
      return {
        memory: { drained: Number(drained), low, legs: o.legs, recovered },
        progress: drained
          ? 0.5 + (0.5 * recovered) / Math.max(0.1, s.initial.legs - low)
          : s.initial.legs - o.legs,
        // Match the rounded Legs display. Require real recovery while easing, but
        // do not demand that every fraction was recovered with the key held.
        retry: drained && o.legs >= 0.995 && recovered < 0.1,
        done: drained && o.legs >= 0.995 && recovered >= 0.1,
      };
    },
  },
  {
    id: 'draft',
    goal: 'draft',
    setup: { position: 'wheel', legs: 0.6 },
    highlight: 'legs',
    cards: ['draft', 'legs'],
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
    id: 'matches',
    goal: 'matches',
    setup: { position: 'wheel', legs: 1, matches: 1 },
    highlight: 'matches',
    cards: ['matches', 'matches'],
    hintAfter: 0,
    timeout: 60,
    objective: (s, o) => burnObjective(s, o, false),
  },
  {
    id: 'boost',
    goal: 'boost',
    setup: { position: 'wheel', legs: 1, atPad: true },
    highlight: 'zone',
    cards: ['zone', 'road'],
    hintAfter: 0,
    timeout: 40,
    objective: (s, o) => burnObjective(s, o, true),
  },
  {
    id: 'center-line',
    goal: 'center-line',
    setup: { position: 'wheel', legs: 1 },
    highlight: 'road',
    cards: ['road', 'road'],
    hintAfter: 0,
    timeout: 60,
    objective: (s, o) => {
      const end = o.lineEnd ?? Infinity;
      const wrongSide =
        o.s >= (o.lineStart ?? Infinity) && o.s <= end && (o.d < 0.6 || o.offRoad === true);
      const warning = o.lineContact || wrongSide ? o.time + 2 : (s.memory.warning ?? 0);
      const touched = s.memory.touched === 1 || o.lineContact === true || wrongSide;
      return {
        memory: { warning, touched: Number(touched) },
        progress: (o.s - s.initial.s) / (end - s.initial.s),
        retry: o.s > end && touched,
        done: o.s > end && !touched && o.d >= 0.6 && !o.offRoad,
      };
    },
  },
  {
    id: 'move-up',
    goal: 'move-up',
    setup: { position: 'back', legs: 1 },
    highlight: 'place',
    cards: ['place'],
    hintAfter: 8,
    timeout: 50,
    objective: (s, o) => ({
      memory: {},
      progress: (s.initial.place - o.place) / Math.max(1, s.initial.place - 3),
      retry: o.s >= s.initial.corner,
      done: s.initial.place === 6 && o.place <= 3 && o.s < s.initial.corner,
    }),
  },
  {
    id: 'corners',
    goal: 'corners',
    setup: { position: 'wheel', legs: 1 },
    highlight: 'draft',
    cards: ['draft'],
    hintAfter: 8,
    timeout: 180,
    objective: cornerObjective,
  },
  {
    id: 'sprint',
    goal: 'sprint',
    setup: { position: 'wheel', legs: 1 },
    highlight: 'matches',
    cards: ['matches'],
    hintAfter: 8,
    timeout: 300,
    objective: (_s, o) => finishObjective(o, true),
  },
  {
    id: 'graduation',
    goal: 'graduation',
    setup: { position: 'wheel', legs: 1 },
    highlight: 'place',
    cards: ['place'],
    hintAfter: 8,
    timeout: 900,
    objective: (_s, o) => finishObjective(o, false),
  },
];

export function beginLesson(script: readonly Lesson[], id: string, o: Observation): LessonState {
  const lesson = script.find((l) => l.id === id) ?? script[0];
  if (!lesson) throw new Error('A tutorial needs a lesson');
  return {
    id: lesson.id,
    phase: 'card',
    card: 0,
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
export function nextLesson(
  script: readonly Lesson[],
  s: LessonState,
  o: Observation,
  skipped: boolean,
): LessonState {
  if (s.phase === 'done') return s;
  skipped = skipped && s.phase !== 'nice' && !s.completed.includes(s.id);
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
  if (s.phase === 'demo') return s;
  if (s.id === 'center-line' && s.phase === 'card' && s.card === 0) return { ...s, phase: 'demo' };
  if (s.phase === 'live') return nextLesson(script, s, o, true);
  const lesson = script.find((l) => l.id === s.id)!;
  if (s.phase === 'card' && s.card + 1 < lesson.cards.length) return { ...s, card: s.card + 1 };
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
  if (s.phase === 'nice')
    return o.time - s.since >= 1.2 - 1e-8 ? nextLesson(script, s, o, false) : s;
  if (s.phase !== 'live') return s;
  const lesson = script.find((l) => l.id === s.id)!;
  const result = lesson.objective(s, o, o.time - s.last);
  const retry = result.retry || (!o.racing && !result.done) || o.time - s.since >= lesson.timeout;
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
