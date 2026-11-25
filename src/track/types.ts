export interface CoursePoint {
  lat: number;
  lon: number;
  /** Real distance along the loop, metres. */
  m: number;
  /** Elevation, metres. */
  ele: number;
}

export interface SectorConfig {
  name: 'feed' | 'climb' | 'descent';
  gameStart: number;
  gameEnd: number;
  realStartM: number;
  realEndM: number;
  turnScale: number;
  /** Curvature cap, 1/m. */
  maxCurvature: number;
  gradeScale: number;
  /** Grade cap, rise over run (0.14 = 14%). */
  maxGrade: number;
}

export interface Landmarks {
  feedStart: number;
  feedHandUp: number;
  feedEnd: number;
  /** KOM banner. */
  summit: number;
  /** Finish banner, just before the end. */
  finish: number;
}

export interface TrackConfig {
  step: number;
  roadWidth: number;
  sectors: readonly SectorConfig[];
  landmarks: Landmarks;
}

/**
 * World axes (three.js, right-handed): x = east, y = up, z = south.
 * Heading is a compass bearing in radians (0 = north, clockwise positive), unwrapped
 * along the track. Forward = (sin h, 0, -cos h); right = (cos h, 0, sin h).
 */
export interface TrackSample {
  s: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** 1/m, positive = turning right. */
  curvature: number;
  /** Rise over run. */
  grade: number;
}

export interface Track {
  length: number;
  step: number;
  roadWidth: number;
  samples: readonly TrackSample[];
  landmarks: Landmarks;
  sectors: readonly SectorConfig[];
}
