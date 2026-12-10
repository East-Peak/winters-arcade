/**
 * What the game remembers about courses in this browser: which one was picked last, and the
 * best time on each. Storage can be missing, full or forbidden (private windows, in-app
 * browsers): nothing here throws, and a lost value just falls back.
 */
import { COURSE_IDS } from '../track/courses';
import type { CourseId } from '../track/course';
import type { TallyStore } from './tally';

const isCourse = (value: unknown): value is CourseId =>
  typeof value === 'string' && (COURSE_IDS as readonly string[]).includes(value);

function readJson(store: TallyStore): unknown {
  try {
    const raw = store.read();
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function writeJson(store: TallyStore, value: unknown): void {
  try {
    store.write(JSON.stringify(value));
  } catch {
    // Unwritable storage: it is kept in memory for this visit.
  }
}

/** The player's best time on the course just raced. */
export interface BestTime {
  readonly seconds: number;
  /** This race set it. */
  readonly isNew: boolean;
}

export interface CoursePick {
  get(): CourseId;
  set(id: CourseId): void;
}

/** The course picked last, or `fallback` for a first visit. */
export function createCoursePick(store: TallyStore, fallback: CourseId): CoursePick {
  const stored = readJson(store);
  let current: CourseId = isCourse(stored) ? stored : fallback;
  return {
    get: () => current,
    set(id) {
      current = id;
      writeJson(store, id);
    },
  };
}

/** The most laps a remembered pick or a best time may be for. */
const MOST_LAPS = 9;

export interface LapsPick {
  get(): number;
  /** Has a number of laps ever been picked? Until then a course has the laps of its own default. */
  chosen(): boolean;
  set(laps: number): void;
}

/** The number of laps picked last; one for a first visit. The course decides whether it offers it. */
export function createLapsPick(store: TallyStore): LapsPick {
  const stored = readJson(store);
  const remembered =
    typeof stored === 'number' && Number.isInteger(stored) && stored >= 1 && stored <= MOST_LAPS;
  let current = remembered ? stored : 1;
  let chosen = remembered;
  return {
    get: () => current,
    chosen: () => chosen,
    set(laps) {
      current = laps;
      chosen = true;
      writeJson(store, laps);
    },
  };
}

export interface Bests {
  /** The fastest time (seconds) on a course over `laps` (one unless said), or null before one has been set. */
  best(course: CourseId, laps?: number): number | null;
  /** A finished race's time: the best afterwards, and whether this was it. */
  record(course: CourseId, seconds: number, laps?: number): { best: number; isNew: boolean };
}

/** A race of one lap is kept under the course's own name, as it always was; a longer one beside it. */
const bestKey = (course: CourseId, laps: number): string =>
  laps === 1 ? course : `${course}@${laps}`;

/** Best times, kept apart for each course and each number of laps. */
export function createBests(store: TallyStore): Bests {
  const times: Record<string, number> = {};
  const stored = readJson(store);
  if (typeof stored === 'object' && stored !== null) {
    for (const id of COURSE_IDS) {
      for (let laps = 1; laps <= MOST_LAPS; laps++) {
        const key = bestKey(id, laps);
        const value = (stored as Record<string, unknown>)[key];
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) times[key] = value;
      }
    }
  }
  return {
    best: (course, laps = 1) => times[bestKey(course, laps)] ?? null,
    record(course, seconds, laps = 1) {
      const key = bestKey(course, laps);
      const before = times[key];
      const isNew = before === undefined || seconds < before;
      if (isNew) {
        times[key] = seconds;
        writeJson(store, times);
      }
      return { best: isNew ? seconds : (before as number), isNew };
    },
  };
}

/** Keep existing stores intact; combined experiments receive combined suffixes. */
export function bestsSuffix(cooperation: boolean, leaderFree: boolean, refRule?: 'gamble'): string {
  const pickup = cooperation ? '.cooperation' : leaderFree ? '.leader-free' : '';
  return pickup + (refRule === 'gamble' ? '.ref-gamble' : '');
}
