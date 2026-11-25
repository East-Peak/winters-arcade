export interface CoursePoint {
  readonly lat: number;
  readonly lon: number;
  /** Real distance along the loop, metres. */
  readonly m: number;
  /** Elevation, metres. */
  readonly ele: number;
}

export interface SectorConfig {
  readonly name: 'feed' | 'climb' | 'descent';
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
}

export interface Landmarks {
  readonly feedStart: number;
  readonly feedHandUp: number;
  readonly feedEnd: number;
  /** KOM banner. */
  readonly summit: number;
  /** Finish banner, just before the end. */
  readonly finish: number;
}

export interface TrackConfig {
  readonly step: number;
  readonly roadWidth: number;
  readonly sectors: readonly SectorConfig[];
  readonly landmarks: Landmarks;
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
  readonly length: number;
  readonly step: number;
  readonly roadWidth: number;
  readonly samples: readonly TrackSample[];
  readonly landmarks: Landmarks;
  readonly sectors: readonly SectorConfig[];
}
