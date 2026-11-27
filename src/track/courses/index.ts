import profile from '../../data/course-profile.json';
import { buildTrack } from '../build';
import type { CourseDefinition, CourseId } from '../course';
import type { CoursePoint, Track, TrackConfig } from '../types';
import { SLICE_COURSE } from './slice';
import { WINTERS_COURSE } from './winters';

/**
 * Every course the game ships, by id. This folder is the only place a course is named:
 * the game, the lab, the goldens and the scripts ask for a course by id.
 */
const COURSES: Readonly<Record<CourseId, CourseDefinition>> = {
  slice: SLICE_COURSE,
  winters: WINTERS_COURSE,
};

export const COURSE_IDS: readonly CourseId[] = Object.keys(COURSES) as CourseId[];

/** The course a bare `buildTrack` call rides, and the one the lab and goldens use unless told otherwise. */
export const DEFAULT_COURSE_ID: CourseId = 'slice';

/** The order the title offers the courses in: the full lap first, and it is the first pick. */
export const PICKER_ORDER: readonly CourseId[] = ['winters', 'slice'];

export function courseDefinition(id: CourseId): CourseDefinition {
  const course = COURSES[id];
  if (!course) throw new RangeError(`unknown course "${String(id)}"`);
  return course;
}

/** Geometry settings for a course: the grid step, the road, and the (frozen) course itself. */
export function trackConfig(id: CourseId): TrackConfig {
  return Object.freeze({ step: 5, roadWidth: 7, course: courseDefinition(id) });
}

export const DEFAULT_TRACK_CONFIG: TrackConfig = trackConfig(DEFAULT_COURSE_ID);

/** The track for a course, built from the whole loop's profile. */
export function loadTrack(id: CourseId): Track {
  return buildTrack(profile.points as readonly CoursePoint[], trackConfig(id));
}
