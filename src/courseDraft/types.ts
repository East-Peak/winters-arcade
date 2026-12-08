import type { CoursePoint } from '../track/types';

/** The road file shape the game reads (`src/data/course-profile.json`). */
export interface RoadFile {
  /** Original vertices retained only for corner-preserving course shapes. */
  readonly vertices?: readonly CoursePoint[];
  readonly length_m: number;
  readonly step_m: number;
  readonly points: readonly CoursePoint[];
}
