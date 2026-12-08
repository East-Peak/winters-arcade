import type { CoursePoint } from '../track/types';

export interface CourseRing {
  /** Real road distance, including the closing gap, in meters. */
  readonly lapM: number;
  /** Highest minus lowest smoothed, sampled elevation, in meters. */
  readonly climbM: number;
  /** East, south, and meters above the smoothed low point. Closure is implied. */
  readonly points: readonly [number, number, number][];
}

export interface RingOptions {
  /** Number of evenly spaced samples; at least three. Default: 240. */
  readonly points?: number;
  /** Full width of the circular moving average, in meters. Zero disables it. */
  readonly smoothM?: number;
}

const DEGREE_M = (Math.PI / 180) * 6371008.8;
const wrap = (v: number, length: number): number => ((v % length) + length) % length;

/**
 * A local, flat road outline. The road's m values supply distance; when its final point is
 * short of the start, the geographic closing gap completes the lap. An explicit closing
 * point can supply the exact lap distance. Input distances must increase from zero.
 *
 * Integrating the piecewise-linear road over a circular window smooths before sampling,
 * without favoring densely recorded GPS points. The default window is about 1% (0.8%) of the lap.
 */
export function courseRing(road: readonly CoursePoint[], opts: RingOptions = {}): CourseRing {
  const count = opts.points ?? 240;
  if (!Number.isInteger(count) || count < 3) throw new RangeError('points must be an integer >= 3');
  if (road.length < 2 || road[0]!.m !== 0)
    throw new RangeError('road must start at zero and have at least two points');
  for (let i = 0; i < road.length; i++) {
    const p = road[i]!;
    if (![p.lat, p.lon, p.m, p.ele].every(Number.isFinite) || (i > 0 && p.m <= road[i - 1]!.m)) {
      throw new RangeError('road coordinates must be finite and distances must increase');
    }
  }
  const first = road[0]!;
  const last = road[road.length - 1]!;
  const latitudes = road.map((p) => p.lat);
  const longitudes = road.map((p) => p.lon);
  const lat0 = (Math.min(...latitudes) + Math.max(...latitudes)) / 2;
  const lon0 = (Math.min(...longitudes) + Math.max(...longitudes)) / 2;
  const eastScale = DEGREE_M * Math.cos((lat0 * Math.PI) / 180);
  const closingM = Math.hypot(
    (last.lon - first.lon) * DEGREE_M * Math.cos(((last.lat + first.lat) * Math.PI) / 360),
    (last.lat - first.lat) * DEGREE_M,
  );
  const lapM = last.m + closingM;
  const windowM = opts.smoothM ?? lapM * 0.008;
  if (!Number.isFinite(windowM) || windowM < 0 || windowM > lapM) {
    throw new RangeError('smoothM must be between zero and the lap length');
  }
  const distances = road.map((p) => p.m);
  const values = road.map((p): [number, number, number] => [
    (p.lon - lon0) * eastScale,
    (lat0 - p.lat) * DEGREE_M,
    p.ele,
  ]);
  // Even an explicit closing point uses the start's values to keep the seam circular.
  if (closingM > 0) {
    distances.push(lapM);
    values.push([...values[0]!]);
  } else {
    values[values.length - 1] = [...values[0]!];
  }

  const sampleAxis = (axis: 0 | 1 | 2): number[] => {
    const prefix = [0];
    for (let j = 1; j < values.length; j++) {
      prefix.push(
        prefix[j - 1]! +
          ((values[j - 1]![axis] + values[j]![axis]) / 2) * (distances[j]! - distances[j - 1]!),
      );
    }
    const at = (m: number, integrate: boolean): number => {
      const t = wrap(m, lapM);
      let low = 0;
      let high = distances.length - 1;
      while (high - low > 1) {
        const mid = Math.floor((low + high) / 2);
        if (distances[mid]! <= t) low = mid;
        else high = mid;
      }
      const d = t - distances[low]!;
      const a = values[low]![axis];
      const slope = (values[high]![axis] - a) / (distances[high]! - distances[low]!);
      return integrate
        ? Math.floor(m / lapM) * prefix[prefix.length - 1]! +
            prefix[low]! +
            a * d +
            (slope * d * d) / 2
        : a + slope * d;
    };
    return Array.from({ length: count }, (_, i) => {
      const m = (i * lapM) / count;
      return windowM === 0
        ? at(m, false)
        : (at(m + windowM / 2, true) - at(m - windowM / 2, true)) / windowM;
    });
  };
  const x = sampleAxis(0);
  const y = sampleAxis(1);
  const z = sampleAxis(2);
  const cx = (Math.min(...x) + Math.max(...x)) / 2;
  const cy = (Math.min(...y) + Math.max(...y)) / 2;
  const radius = Math.max(...x.map((v, i) => Math.hypot(v - cx, y[i]! - cy)));
  const scale = radius > 0 ? 100 / radius : 0;
  const bottom = Math.min(...z);
  const tenth = (v: number): number => Math.round(v * 10) / 10 || 0;
  return {
    lapM,
    climbM: Math.max(...z) - bottom,
    points: x.map((v, i) => [
      tenth((v - cx) * scale),
      tenth((y[i]! - cy) * scale),
      Math.round(z[i]! - bottom),
    ]),
  };
}

/** Rise/run over three neighbors on each side (fewer for small rings), wrapping at the seam. */
export function ringGrade(ring: CourseRing, i: number): number {
  const n = ring.points.length;
  const reach = Math.min(3, Math.floor((n - 1) / 2));
  if (reach < 1 || ring.lapM <= 0) return 0;
  const before = ring.points[wrap(i - reach, n)]!;
  const after = ring.points[wrap(i + reach, n)]!;
  return (after[2] - before[2]) / ((2 * reach * ring.lapM) / n);
}
