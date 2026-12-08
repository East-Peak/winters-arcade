/**
 * Where the sea is near the road. In OpenStreetMap the sea is not a polygon: it is the
 * `natural=coastline` ways, so this part reads those and measures distance to the shore.
 *
 * Honest limit: distance to the coast is not visibility. Hills, trees and buildings can hide
 * the sea from a road that is close to it, and a far road can see it from a ridge.
 */
import {
  bearingAt,
  nearestOnLine,
  resampleRoute,
  sideOf,
  type Plane,
  type RouteLine,
  type XY,
} from './geo';
import type { ReducedElement } from './overpass';
import { runs } from './water';

/** Coastline farther than this from the road is not reported. */
export const SEA_RANGE_M = 5000;
/** Stretches of road within this of the coast are listed as spans. */
export const SEA_NEAR_M = 3000;

export function seaQuery(line: string): string {
  return `[out:json][timeout:180];way["natural"="coastline"](around:${SEA_RANGE_M},${line});out tags geom;`;
}

export interface SeaPart {
  /** Closest approach of the road to the coast, in meters. */
  readonly nearestM: number;
  /** Route meters at that closest approach. */
  readonly atM: number;
  readonly side: 'left' | 'right';
  /** Separate runs of road within SEA_NEAR_M of the coast (gaps over 500 m split them). */
  readonly spans: readonly (readonly [number, number])[];
}

export interface SeaResult {
  /** Null when no coastline lies within SEA_RANGE_M of any part of the road. */
  readonly sea: SeaPart | null;
  /** Distance to the coast at each route point, null beyond range; null overall without a sea. */
  readonly seaM: (number | null)[] | null;
}

export function buildSea(
  route: RouteLine,
  plane: Plane,
  elements: readonly ReducedElement[],
  spacingM: number,
): SeaResult {
  const shores: XY[][] = elements
    .filter((el) => el.type === 'way' && el.tags['natural'] === 'coastline' && el.geom)
    .map((el) => (el.geom ?? []).map(([la, lo]) => plane.xy(la, lo)));
  const nearest = (xy: XY): { dist: number; at: XY | null } => {
    let best: { dist: number; at: XY | null } = { dist: Infinity, at: null };
    for (const sh of shores) {
      const n = nearestOnLine(xy, sh);
      if (n.dist < best.dist) best = n;
    }
    return best;
  };
  let best: { dist: number; s: number; side: 'left' | 'right' } | null = null;
  const near: number[] = [];
  for (const p of resampleRoute(route, 100)) {
    const xy = plane.xy(p.lat, p.lon);
    const n = nearest(xy);
    if (!n.at || n.dist > SEA_RANGE_M) continue;
    if (n.dist <= SEA_NEAR_M) near.push(p.s);
    if (!best || n.dist < best.dist) {
      best = { dist: n.dist, s: p.s, side: sideOf(bearingAt(route, p.s, 50), xy, n.at) };
    }
  }
  if (!best) return { sea: null, seaM: null };
  const seaM = resampleRoute(route, spacingM).map((p) => {
    const d = nearest(plane.xy(p.lat, p.lon)).dist;
    return d > SEA_RANGE_M ? null : Math.round(d);
  });
  return {
    sea: {
      nearestM: Math.round(best.dist),
      atM: Math.round(best.s),
      side: best.side,
      spans: runs(near).map(([a, b]) => [Math.round(a), Math.round(b)] as const),
    },
    seaM,
  };
}
