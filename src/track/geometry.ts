/** Pure geometry helpers for the course -> track pipeline. */

const EARTH_RADIUS_M = 6_371_000;
const DEG = Math.PI / 180;

export interface LatLon {
  lat: number;
  lon: number;
}

/** Local planar metres: x = east, n = north. */
export interface LocalPoint {
  x: number;
  n: number;
}

/** Equirectangular projection about the centroid of the given points. */
export function projectPoints(points: readonly LatLon[]): LocalPoint[] {
  if (points.length === 0) return [];
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lon0 = points.reduce((s, p) => s + p.lon, 0) / points.length;
  const cosLat = Math.cos(lat0 * DEG);
  return points.map((p) => ({
    x: EARTH_RADIUS_M * cosLat * (p.lon - lon0) * DEG,
    n: EARTH_RADIUS_M * (p.lat - lat0) * DEG,
  }));
}

/** Centered moving average; the window shrinks symmetrically-clipped at the array ends. */
export function movingAverage(values: readonly number[], window: number): number[] {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    const lo = Math.max(0, i - half);
    const hi = Math.min(values.length - 1, i + half);
    let sum = 0;
    for (let j = lo; j <= hi; j++) sum += values[j] as number;
    return sum / (hi - lo + 1);
  });
}

/** Wrap an angle difference into (-pi, pi]. */
export function wrapAngle(a: number): number {
  const twoPi = 2 * Math.PI;
  let w = a % twoPi;
  if (w > Math.PI) w -= twoPi;
  else if (w <= -Math.PI) w += twoPi;
  return w;
}

/** Compass bearing in radians (0 = north, clockwise positive) from (x0,n0) to (x1,n1). */
export function bearing(x0: number, n0: number, x1: number, n1: number): number {
  const b = Math.atan2(x1 - x0, n1 - n0);
  return b < 0 ? b + 2 * Math.PI : b;
}
