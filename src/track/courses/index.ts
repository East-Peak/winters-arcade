import type { CompiledCourse } from './compiled';
import { RELEASED_COURSE_IDS } from './released';
import profile from '../../data/course-profile.json';
import { buildTrack } from '../build';
import { freezeCourse, type CourseDefinition, type CourseId } from '../course';
import type { CoursePoint, Track, TrackConfig } from '../types';
import { BERKELEY_COURSE, BERKELEY_ROAD } from './berkeley';
import { PESCADERO_COURSE, PESCADERO_ROAD } from './pescadero';
import { SLICE_COURSE } from './slice';
import { WINTERS_COURSE } from './winters';

/**
 * Every course the game ships, by id. This folder is the only place a course is named:
 * the game, the lab, the goldens and the scripts ask for a course by id.
 */
const COURSES: Readonly<Record<CourseId, CourseDefinition>> = {
  slice: SLICE_COURSE,
  winters: WINTERS_COURSE,
  berkeley: BERKELEY_COURSE,
  pescadero: PESCADERO_COURSE,
};

/** The road each course is built on: the shipped loop for the first two, the compiler's own for the rest. */
const ROADS: Readonly<Record<CourseId, readonly CoursePoint[]>> = {
  slice: profile.points,
  winters: profile.points,
  berkeley: BERKELEY_ROAD,
  pescadero: PESCADERO_ROAD,
};

const compiled = new Map<CourseId, CompiledCourse>();

/** Admit an already validated, explicitly requested draft without changing public lists. */
export function registerCompiledCourse(value: CompiledCourse): void {
  if (Object.hasOwn(COURSES, value.course.id)) return;
  compiled.set(value.course.id, value);
}

export function courseOutlineShape(id: CourseId): 'loop' | 'out-and-back' | 'point-to-point' {
  return compiled.get(id)?.outlineShape ?? 'loop';
}

/** The road points a course is built on. */
export function courseRoad(id: CourseId): readonly CoursePoint[] {
  const road = Object.hasOwn(ROADS, id) ? ROADS[id] : compiled.get(id)?.road.points;
  if (!road) throw new RangeError(`unknown course "${String(id)}"`);
  return road;
}

export const COURSE_IDS: readonly CourseId[] = RELEASED_COURSE_IDS;

/**
 * The courses the balance targets and the league are set for. A tool that measures "every course"
 * by default takes these; a course not listed (Berkeley and Pescadero, for now) is still measured when named.
 */
export const COURSES_WITH_TARGETS: readonly CourseId[] = Object.freeze(['slice', 'winters']);

/** The course a bare `buildTrack` call rides, and the one the lab and goldens use unless told otherwise. */
export const DEFAULT_COURSE_ID: CourseId = 'slice';

/** The order the title offers the courses in: the full lap first (it is the first pick), the Cantelow cut, then Berkeley and Pescadero. */
export const PICKER_ORDER: readonly CourseId[] = Object.freeze([
  'winters',
  ...COURSE_IDS.filter((id) => id !== 'winters'),
]);

/**
 * The title's event for each course: courses naming the same event are one row there, told apart by
 * their variant. Cantelow is a cut of the Winters race, so it is grouped under it; it stays its own
 * course in every other way. Kept here, not in the course definitions, which the goldens fingerprint.
 */
export interface PickerEvent {
  readonly id: string;
  readonly name: string;
  /** What the course is called among its event's, on the picker's line; absent: its choice's name. */
  readonly variant?: string;
  /** The event the game puts first and picks for a first visit: the owner's own race. */
  readonly featured?: boolean;
}
const PICKER_EVENTS: Readonly<Record<string, PickerEvent>> = Object.freeze({
  winters: Object.freeze({ id: 'winters', name: 'WINTERS', variant: 'FULL LAP', featured: true }),
  slice: Object.freeze({ id: 'winters', name: 'WINTERS', variant: 'CANTELOW', featured: true }),
  berkeley: Object.freeze({ id: 'berkeley-hills', name: 'BERKELEY HILLS' }),
  pescadero: Object.freeze({ id: 'pescadero', name: 'PESCADERO' }),
});

/** The course a first visit starts on: the featured event's first course, else the first in the picker. */
export function featuredCourse(): CourseId {
  return (
    PICKER_ORDER.find((id) => PICKER_EVENTS[id]?.featured === true) ?? (PICKER_ORDER[0] as CourseId)
  );
}

/** The event a course is offered under on the title. */
export function pickerEvent(id: CourseId): PickerEvent | undefined {
  return PICKER_EVENTS[id];
}

/**
 * The tune each course plays unless the player picks another. Kept here, not in the course
 * definitions, which the goldens fingerprint. Berkeley uses tune b until one is written for it.
 */
/** A tune's name, as the audio module spells them (the track code does not import it). */
type TuneName = 'a' | 'b' | 'c';
const COURSE_TUNES: Readonly<Record<string, TuneName>> = Object.freeze({
  winters: 'a',
  slice: 'a',
  berkeley: 'b',
  pescadero: 'b',
});

/** The tune a course plays by default. */
export function courseTune(id: CourseId): TuneName {
  return COURSE_TUNES[id] ?? 'a';
}

/** How many laps a circuit may be raced over. A road that does not close is ridden once. */
const CIRCUIT_LAPS: readonly number[] = Object.freeze([1, 2, 3]);
const ONE_LAP: readonly number[] = Object.freeze([1]);

/** The numbers of laps a course can be raced over; the first is the one it has unless asked. */
export function lapChoices(id: CourseId): readonly number[] {
  const course = courseDefinition(id);
  if (!course.loop) return ONE_LAP;
  return CIRCUIT_LAPS.includes(course.laps) ? CIRCUIT_LAPS : [...CIRCUIT_LAPS, course.laps];
}

const longer = new Map<string, CourseDefinition>();

/** A course as the game ships it, or (a circuit only) the same course raced over more laps. */
export function courseDefinition(id: CourseId, laps?: number): CourseDefinition {
  const course = Object.hasOwn(COURSES, id) ? COURSES[id] : compiled.get(id)?.course;
  if (!course) throw new RangeError(`unknown course "${String(id)}"`);
  if (laps === undefined || laps === course.laps) return course;
  if (!lapChoices(id).includes(laps)) {
    throw new RangeError(`course "${id}" is not raced over ${laps} laps`);
  }
  const key = `${id}@${laps}`;
  let made = longer.get(key);
  if (!made) longer.set(key, (made = freezeCourse({ ...course, laps })));
  return made;
}

/** Geometry settings for a course: the grid step, the road, and the (frozen) course itself. */
export function trackConfig(id: CourseId, laps?: number): TrackConfig {
  return Object.freeze({ step: 5, roadWidth: 7, course: courseDefinition(id, laps) });
}

export const DEFAULT_TRACK_CONFIG: TrackConfig = trackConfig(DEFAULT_COURSE_ID);

/** The track for a course, built from its own road. */
export function loadTrack(id: CourseId, laps?: number): Track {
  const config = trackConfig(id, laps);
  return compiled.get(id)?.build(config.course.laps) ?? buildTrack(courseRoad(id), config);
}
