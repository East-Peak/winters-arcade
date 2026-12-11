import { edgeAt, roadStations } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { boxesOverlap, roadClear, sidewalkOuter, type StreetBox } from './urbanPlan';

export const STREET_CLEARANCE = 0.15;
type Point = readonly [number, number];
const expanded = (p: StreetBox, clearance = STREET_CLEARANCE): StreetBox => ({
  ...p,
  hx: p.hx + clearance,
  hz: p.hz + clearance,
});

/** One shared ledger for buildings, lamps, trees, barriers and furniture. */
export function reserveStreet(
  p: StreetBox,
  occupied: StreetBox[],
  clearance = STREET_CLEARANCE,
): boolean {
  if (occupied.some((q) => boxesOverlap(expanded(p, clearance), q))) return false;
  occupied.push(p);
  return true;
}

interface Apron {
  corners: Point[];
  edge: StreetBox;
}
const aprons = new WeakMap<Track, Apron[]>();
function sidewalk(track: Track): Apron[] {
  const cached = aprons.get(track);
  if (cached) return cached;
  const result: Apron[] = [];
  const widths = new Map<string, number>();
  const point = (s: number, side: number, outer: boolean): Point => {
    const key = `${s}|${side}`;
    if (outer && !widths.has(key)) widths.set(key, sidewalkOuter(track, s, side));
    const p = toWorld(track, s, side * (outer ? widths.get(key)! : edgeAt(track, s, side)));
    return [p.x, p.z];
  };
  const stations = roadStations(track);
  for (let i = 0; i < stations.length - 1; i++) {
    const s = stations[i]!,
      end = stations[i + 1]!;
    for (const side of [-1, 1]) {
      const a = point(s, side, true),
        b = point(end, side, true);
      result.push({
        corners: [point(s, side, false), point(end, side, false), b, a],
        edge: {
          prop: 'sidewalk-edge',
          x: (a[0] + b[0]) / 2,
          z: (a[1] + b[1]) / 2,
          y: 0,
          s,
          lateral: side,
          yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
          hx: 0,
          hz: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2,
        },
      });
    }
  }
  aprons.set(track, result);
  return result;
}
const cross = (a: Point, b: Point, p: Point) =>
  (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
function inTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const signs = [cross(a, b, p), cross(b, c, p), cross(c, a, p)];
  return signs.every((v) => v >= -1e-8) || signs.every((v) => v <= 1e-8);
}

/** Match the rendered apron quads. Corners inside plus no boundary crossing tests the whole box,
 * not just its origin; a narrowed sidewalk or returning leg can veto a candidate. */
export function sidewalkContains(track: Track, box: StreetBox): boolean {
  const p = expanded(box);
  if (!roadClear(track, p)) return false;
  const nearby = sidewalk(track).filter(
    ({ edge }) => Math.hypot(edge.x - p.x, edge.z - p.z) < edge.hz + Math.hypot(p.hx, p.hz) + 10,
  );
  if (nearby.some(({ edge }) => boxesOverlap(p, edge))) return false;
  for (const x of [-p.hx, p.hx])
    for (const z of [-p.hz, p.hz]) {
      const q: Point = [
        p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
        p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
      ];
      if (
        !nearby.some(
          ({ corners: [a, b, c, d] }) => inTriangle(q, a!, b!, c!) || inTriangle(q, a!, c!, d!),
        )
      )
        return false;
    }
  return true;
}
