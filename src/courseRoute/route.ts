import { makeRoute, pointAt, type LatLon } from '../courseSheet/geo';

export type Shape = 'loop' | 'out-and-back' | 'point-to-point';
export interface Recipe {
  readonly name: string;
  readonly shape: Shape;
  readonly waypoints: readonly LatLon[];
}
export interface Elevated extends LatLon {
  readonly ele: number;
}
const same = (a: LatLon, b: LatLon): boolean => a.lat === b.lat && a.lon === b.lon;
export function coordinate(lat: unknown, lon: unknown): LatLon {
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    typeof lon !== 'number' ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180
  )
    throw new Error('invalid latitude/longitude');
  return { lat, lon };
}
export function parseRecipe(value: unknown): Recipe {
  if (!value || typeof value !== 'object') throw new Error('recipe must be an object');
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).some((k) => !['name', 'shape', 'waypoints'].includes(k)) ||
    typeof r.name !== 'string' ||
    !r.name.trim() ||
    r.name.length > 200 ||
    typeof r.shape !== 'string' ||
    !['loop', 'out-and-back', 'point-to-point'].includes(r.shape) ||
    !Array.isArray(r.waypoints) ||
    r.waypoints.length < 2 ||
    r.waypoints.length > 100
  )
    throw new Error('expected name, shape, and 2–100 waypoints');
  const waypoints = r.waypoints.map((p: unknown) => {
    if (!Array.isArray(p) || p.length !== 2) throw new Error('waypoint must be [lat, lon]');
    return coordinate(p[0], p[1]);
  });
  if (waypoints.every((p) => same(p, waypoints[0]!))) throw new Error('need distinct waypoints');
  return { name: r.name, shape: r.shape as Shape, waypoints };
}
export function routerWaypoints(r: Recipe): LatLon[] {
  const pts = [...r.waypoints];
  if (r.shape === 'loop' && !same(pts[0]!, pts.at(-1)!)) pts.push(pts[0]!);
  return pts;
}
export function assemble<T extends LatLon>(line: readonly T[], shape: Shape): T[] {
  return shape === 'out-and-back' ? [...line, ...line.slice(0, -1).reverse()] : [...line];
}
/** Always retain the exact end, including the loop seam and outbound turnaround. */
export function resample(line: readonly LatLon[], step = 25): LatLon[] {
  if (!Number.isFinite(step) || step <= 0) throw new Error('invalid sample spacing');
  const route = makeRoute(line);
  if (line.length < 2 || !Number.isFinite(route.length) || route.length <= 0)
    throw new Error('route has no length');
  const out: LatLon[] = [line[0]!];
  for (let s = step; s < route.length; s += step) out.push(pointAt(route, s));
  out.push(line.at(-1)!);
  return out;
}
export function batches<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 60) out.push(items.slice(i, i + 60));
  return out;
}
export function toGpx(pts: readonly Elevated[]): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="course-route" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    ' <metadata><desc>Road line: OpenStreetMap contributors (ODbL) via OSRM. Heights: USGS 3D Elevation Program (public domain).</desc></metadata>\n' +
    ' <trk><name>lap</name><trkseg>\n' +
    pts
      .map((p) => {
        coordinate(p.lat, p.lon);
        if (!Number.isFinite(p.ele)) throw new Error('invalid elevation');
        return `  <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele.toFixed(1)}</ele></trkpt>\n`;
      })
      .join('') +
    ' </trkseg></trk>\n</gpx>\n'
  );
}
export function totals(pts: readonly Elevated[]): { miles: number; climbFt: number } {
  let climb = 0;
  for (let i = 1; i < pts.length; i++) climb += Math.max(0, pts[i]!.ele - pts[i - 1]!.ele);
  return { miles: makeRoute(pts).length / 1609.344, climbFt: climb / 0.3048 };
}
