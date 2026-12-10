import type { RoadWidthProfile } from './roadWidth';
import type { CourseDefinition } from './course';

export interface CoursePoint {
  readonly lat: number;
  readonly lon: number;
  /** Real distance along the loop, metres. */
  readonly m: number;
  /** Elevation, metres. */
  readonly ele: number;
}

export interface SectorConfig {
  /** What the course calls this stretch; consumers read data off the sector, never the name. */
  readonly name: string;
  readonly gameStart: number;
  readonly gameEnd: number;
  readonly realStartM: number;
  readonly realEndM: number;
  readonly turnScale: number;
  /** Curvature cap, 1/m. */
  readonly maxCurvature: number;
  readonly gradeScale: number;
  /** Grade cap, rise over run (0.14 = 14%). */
  readonly maxGrade: number;
  /** Semitones the music is lifted for while the rider is in this sector. */
  readonly musicLift: number;
}

export interface TrackConfig {
  readonly step: number;
  readonly roadWidth: number;
  readonly course: CourseDefinition;
}

/**
 * World axes (three.js, right-handed): x = east, y = up, z = south.
 * Heading is a compass bearing in radians (0 = north, clockwise positive), unwrapped
 * along the track. Forward = (sin h, 0, -cos h); right = (cos h, 0, sin h).
 */
export interface TrackSample {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  /** 1/m, positive = turning right. */
  readonly curvature: number;
  /** Rise over run. */
  readonly grade: number;
}

export interface Track {
  /** Length of one lap, metres. A race is `course.laps` of them. */
  readonly length: number;
  readonly step: number;
  readonly roadWidth: number;
  /** Opted-in criterium corridor; absent preserves the legacy road exactly. */
  readonly widthProfile?: RoadWidthProfile;
  readonly samples: readonly TrackSample[];
  /**
   * The compass bearing (radians, 0 to 2 pi) of the REAL road at each sample, in sample order.
   * The game road flattens corners; the real one does not, and the wind reads this one.
   */
  readonly realHeadings: readonly number[];
  readonly course: CourseDefinition;
}
