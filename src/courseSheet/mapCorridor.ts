/** Spherical minor-arc distances; same geometry as scripts/osm-extract-layers.py. */
import type { LatLonPair } from './overpass';
type V = [number, number, number];
const EARTH_M = 6371000;
const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V): number => Math.sqrt(dot(a, a));
const unit = (a: V): V => {
  const n = norm(a);
  return n ? [a[0] / n, a[1] / n, a[2] / n] : a;
};
const vector = ([lat, lon]: LatLonPair): V => [
  Math.cos(rad(lat)) * Math.cos(rad(lon)),
  Math.cos(rad(lat)) * Math.sin(rad(lon)),
  Math.sin(rad(lat)),
];
const angle = (a: V, b: V): number => Math.atan2(norm(cross(a, b)), dot(a, b));
const onArc = (p: V, a: V, b: V): boolean => angle(a, p) + angle(p, b) <= angle(a, b) + 1e-10;
function pointArc(p: V, a: V, b: V): number {
  let best = Math.min(angle(p, a), angle(p, b));
  const normal = unit(cross(a, b));
  if (!norm(normal)) return best;
  const d = dot(p, normal);
  const projection = unit([p[0] - d * normal[0], p[1] - d * normal[1], p[2] - d * normal[2]]);
  for (const foot of [projection, projection.map((v) => -v) as V])
    if (norm(foot) && onArc(foot, a, b)) best = Math.min(best, angle(p, foot));
  return best;
}
function distance(a: V, b: V, c: V, d: V): number {
  const hit = unit(cross(cross(a, b), cross(c, d)));
  if (norm(hit))
    for (const p of [hit, hit.map((v) => -v) as V]) if (onArc(p, a, b) && onArc(p, c, d)) return 0;
  return (
    EARTH_M * Math.min(pointArc(a, c, d), pointArc(b, c, d), pointArc(c, a, b), pointArc(d, a, b))
  );
}
export function corridorContains(
  line: LatLonPair[],
  radius: number,
  shapes: LatLonPair[][],
): boolean {
  const segments = line.slice(1).map((p, i) => [vector(line[i]!), vector(p)] as const);
  for (const shape of shapes)
    for (let i = shape.length === 1 ? 0 : 1; i < shape.length; i++) {
      const a = vector(shape[Math.max(0, i - 1)]!),
        b = vector(shape[i]!);
      const midpoint = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      const half = angle(a, b) / 2;
      for (const [c, d] of segments) {
        const limit = half + angle(c, d) / 2 + radius / EARTH_M;
        const center = unit([c[0] + d[0], c[1] + d[1], c[2] + d[2]]);
        if (limit < Math.PI && dot(midpoint, center) < Math.cos(limit)) continue;
        if (distance(a, b, c, d) <= radius) return true;
      }
    }
  return false;
}
/** Matches the existing offline extractor's conservative arc envelope and radius padding. */
export function corridorBounds(
  line: LatLonPair[],
  radius: number,
): [number, number, number, number] {
  const lats = line.map((p) => p[0]),
    lons = line.map((p) => p[1]);
  const bulge = Math.max(
    0,
    ...line
      .slice(1)
      .map(
        (p, i) => Math.min(180, Math.abs(p[0] - line[i]![0]) + Math.abs(p[1] - line[i]![1])) / 2,
      ),
  );
  const pad = deg(radius / EARTH_M);
  const south = Math.max(-90, Math.min(...lats) - bulge - pad),
    north = Math.min(90, Math.max(...lats) + bulge + pad);
  let west = Math.min(...lons),
    east = Math.max(...lons);
  if (east - west >= 180 || south <= -90 || north >= 90) return [-180, south, 180, north];
  const lonPad = deg(
    Math.asin(
      Math.min(
        1,
        Math.sin(Math.min(Math.PI / 2, radius / EARTH_M)) /
          Math.cos(rad(Math.max(Math.abs(south), Math.abs(north)))),
      ),
    ),
  );
  west -= lonPad;
  east += lonPad;
  if (west < -180 || east > 180) return [-180, south, 180, north];
  return [west, south, east, north];
}
