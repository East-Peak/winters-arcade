import type { GpxPoint } from './gpx';
import type { RoadFile } from './types';

const EARTH_RADIUS_M = 6371008.8;

interface Position {
  readonly lat: number;
  readonly lon: number;
}

/** Ground distance between two close points: an equirectangular fit, exact enough at 40 m. */
export function distanceM(a: Position, b: Position): number {
  const mean = (((a.lat + b.lat) / 2) * Math.PI) / 180;
  const dx = (((b.lon - a.lon) * Math.PI) / 180) * Math.cos(mean) * EARTH_RADIUS_M;
  const dy = (((b.lat - a.lat) * Math.PI) / 180) * EARTH_RADIUS_M;
  return Math.hypot(dx, dy);
}

const round = (v: number, places: number): number => {
  const k = 10 ** places;
  return Math.round(v * k) / k;
};

/**
 * The route laid out as a road file: a point every `stepM` metres along it, position and height
 * interpolated between the recorded points. Heights are required; repeated points are dropped.
 * With preserveEnd, the exact endpoint is retained at the rounded route length.
 */
export function resample(
  route: readonly (GpxPoint & { readonly ele: number })[],
  stepM: number,
  preserveEnd = false,
): RoadFile {
  const points: (GpxPoint & { readonly ele: number })[] = [];
  const along: number[] = [];
  for (const p of route) {
    const last = points[points.length - 1];
    const d = last ? distanceM(last, p) : 0;
    if (last && d === 0) continue;
    points.push(p);
    along.push((along[along.length - 1] ?? 0) + d);
  }
  if (points.length < 2)
    throw new RangeError('resample: a route needs at least two distinct points');
  const total = along[along.length - 1] as number;
  const out: RoadFile['points'][number][] = [];
  let seg = 1;
  for (let m = 0; m <= total; m += stepM) {
    while (seg < points.length - 1 && (along[seg] as number) < m) seg++;
    const a = points[seg - 1] as (typeof points)[number];
    const b = points[seg] as (typeof points)[number];
    const from = along[seg - 1] as number;
    const t = (m - from) / ((along[seg] as number) - from);
    out.push({
      lat: round(a.lat + (b.lat - a.lat) * t, 6),
      lon: round(a.lon + (b.lon - a.lon) * t, 6),
      m,
      ele: round(a.ele + (b.ele - a.ele) * t, 1),
    });
  }
  const length = Math.round(total);
  if (preserveEnd) {
    const end = points[points.length - 1]!;
    const endpoint = {
      lat: round(end.lat, 6),
      lon: round(end.lon, 6),
      ele: round(end.ele, 1),
      m: length,
    };
    if (out[out.length - 1]!.m === length) out[out.length - 1] = endpoint;
    else out.push(endpoint);
  }
  return { length_m: length, step_m: stepM, points: out };
}
