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

export interface Bests {
  /** The fastest time (seconds) on a course, or null before one has been set. */
  best(course: CourseId): number | null;
  /** A finished race's time: the best afterwards, and whether this was it. */
  record(course: CourseId, seconds: number): { best: number; isNew: boolean };
}

/** Best times, kept apart for each course. */
export function createBests(store: TallyStore): Bests {
  const times: Partial<Record<CourseId, number>> = {};
  const stored = readJson(store);
  if (typeof stored === 'object' && stored !== null) {
    for (const id of COURSE_IDS) {
      const value = (stored as Record<string, unknown>)[id];
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) times[id] = value;
    }
  }
  return {
    best: (course) => times[course] ?? null,
    record(course, seconds) {
      const before = times[course];
      const isNew = before === undefined || seconds < before;
      if (isNew) {
        times[course] = seconds;
        writeJson(store, times);
      }
      return { best: isNew ? seconds : (before as number), isNew };
    },
  };
}
