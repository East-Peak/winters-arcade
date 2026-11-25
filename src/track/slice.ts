import profile from '../data/course-profile.json';
import { buildTrack } from './build';
import type { CoursePoint, Track } from './types';

/** The Cantelow feed zone -> climb -> summit -> descent slice, built with default config. */
export function loadSliceTrack(): Track {
  return buildTrack(profile.points as readonly CoursePoint[]);
}
