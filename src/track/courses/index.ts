import profile from '../../data/course-profile.json';
import { buildTrack } from '../build';
import { freezeCourse, type CourseDefinition, type CourseId } from '../course';
import type { CoursePoint, Track, TrackConfig } from '../types';
import { BERKELEY_COURSE, BERKELEY_ROAD } from './berkeley';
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
};

/** The road each course is built on: the shipped loop for the first two, the compiler's own for the rest. */
const ROADS: Readonly<Record<CourseId, readonly CoursePoint[]>> = {
  slice: profile.points,
  winters: profile.points,
  berkeley: BERKELEY_ROAD,
};

/** The road points a course is built on. */
export function courseRoad(id: CourseId): readonly CoursePoint[] {
  const road = ROADS[id];
  if (!road) throw new RangeError(`unknown course "${String(id)}"`);
  return road;
}

export const COURSE_IDS: readonly CourseId[] = Object.keys(COURSES) as CourseId[];

/**
 * The courses the balance targets and the league are set for. A tool that measures "every course"
 * by default takes these; a course not listed (Berkeley, for now) is still measured when named.
 */
export const COURSES_WITH_TARGETS: readonly CourseId[] = COURSE_IDS.filter(
  (id) => id !== 'berkeley',
);

/** The course a bare `buildTrack` call rides, and the one the lab and goldens use unless told otherwise. */
export const DEFAULT_COURSE_ID: CourseId = 'slice';

/** The order the title offers the courses in: the full lap first (it is the first pick), the Cantelow cut, then Berkeley. */
export const PICKER_ORDER: readonly CourseId[] = ['winters', 'slice', 'berkeley'];

/** How many laps a circuit may be raced over. A road that does not close is ridden once. */
const CIRCUIT_LAPS: readonly number[] = Object.freeze([1, 2, 3]);
const ONE_LAP: readonly number[] = Object.freeze([1]);

/** The numbers of laps a course can be raced over; the first is the one it has unless asked. */
export function lapChoices(id: CourseId): readonly number[] {
  return courseDefinition(id).loop ? CIRCUIT_LAPS : ONE_LAP;
}

const longer = new Map<string, CourseDefinition>();

/** A course as the game ships it, or (a circuit only) the same course raced over more laps. */
export function courseDefinition(id: CourseId, laps?: number): CourseDefinition {
  const course = COURSES[id];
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
  return buildTrack(courseRoad(id), trackConfig(id, laps));
}
