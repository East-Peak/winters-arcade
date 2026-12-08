/**
 * The road under the route (OpenStreetMap): name, class, and surface, smoothness, lanes and width
 * only where tagged. A tag the map lacks is null, meaning unknown; nothing is defaulted.
 */
import {
  bearingAt,
  nearestOnSegment,
  resampleRoute,
  type Plane,
  type RouteLine,
  type XY,
} from './geo';
import type { ReducedElement } from './overpass';

export const MATCH_M = 25;
/** A way only counts if it runs within this many degrees of the route's heading, either way. */
export const MAX_TURN_DEG = 35;
export const SAMPLE_STEP_M = 50;
export const MIN_STRETCH_M = 100;

export function roadsQuery(line: string): string {
  return `[out:json][timeout:180];way["highway"](around:30,${line});out tags geom;`;
}

export interface Stretch {
  fromM: number;
  toM: number;
  name: string | null;
  highway: string | null;
  surface: string | null;
  smoothness: string | null;
  lanes: number | null;
  width: number | null;
  wayIds: number[];
  /** False where no road of the right direction lies within 25 m. */
  matched: boolean;
}

const sameRoad = (a: Stretch, b: Stretch): boolean =>
  a.name === b.name &&
  a.highway === b.highway &&
  a.surface === b.surface &&
  a.smoothness === b.smoothness &&
  a.lanes === b.lanes &&
  a.width === b.width &&
  a.matched === b.matched;

const absorb = (into: Stretch, other: Stretch): Stretch => ({
  ...into,
  fromM: Math.min(into.fromM, other.fromM),
  toM: Math.max(into.toM, other.toM),
  wayIds: [...new Set([...into.wayIds, ...other.wayIds])],
});

/** Folds stretches shorter than `minM` into their longer neighbor, then joins equal neighbors. */
export function mergeSlivers(stretches: readonly Stretch[], minM: number): Stretch[] {
  let list = stretches.map((s) => ({ ...s }));
  const len = (s: Stretch): number => s.toM - s.fromM;
  const join = (): void => {
    const out: Stretch[] = [];
    for (const s of list) {
      const last = out[out.length - 1];
      if (last && sameRoad(last, s)) out[out.length - 1] = absorb(last, s);
      else out.push(s);
    }
    list = out;
  };
  join();
  for (;;) {
    if (list.length < 2) break;
    let at = -1;
    list.forEach((s, i) => {
      if (len(s) < minM && (at < 0 || len(s) < len(list[at] as Stretch))) at = i;
    });
    if (at < 0) break;
    const prev = list[at - 1];
    const next = list[at + 1];
    const intoPrev = prev !== undefined && (next === undefined || len(prev) >= len(next));
    const target = intoPrev ? at - 1 : at + 1;
    list[target] = absorb(list[target] as Stretch, list[at] as Stretch);
    list.splice(at, 1);
    join();
  }
  return list;
}

const FOOT_M = 0.3048;
const INCH_M = 0.0254;

/** An OpenStreetMap width in meters; numbers, meters, feet and feet-inches are read, the rest is unknown. */
export function parseWidthM(text: string | undefined): number | null {
  if (text === undefined) return null;
  const t = text.trim().toLowerCase().replace(',', '.');
  let m: number | null = null;
  let hit: RegExpExecArray | null;
  if ((hit = /^(\d+(?:\.\d+)?)\s*(?:m)?$/.exec(t))) m = Number(hit[1]);
  else if ((hit = /^(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')$/.exec(t))) m = Number(hit[1]) * FOOT_M;
  else if ((hit = /^(\d+)\s*'\s*(\d+(?:\.\d+)?)\s*"$/.exec(t))) {
    m = Number(hit[1]) * FOOT_M + Number(hit[2]) * INCH_M;
  }
  return m !== null && m > 0 && m <= 100 ? Math.round(m * 1000) / 1000 : null;
}

export function parseLanes(text: string | undefined): number | null {
  const n = text !== undefined && /^\d{1,2}$/.test(text.trim()) ? Number(text) : NaN;
  return n >= 1 && n <= 12 ? n : null;
}

export function buildRoads(
  route: RouteLine,
  plane: Plane,
  elements: readonly ReducedElement[],
): Stretch[] {
  const ways = elements
    .filter((e) => e.type === 'way' && e.geom && e.tags['highway'])
    .map((e) => ({
      el: e,
      line: (e.geom as [number, number][]).map(([la, lo]) => plane.xy(la, lo)),
    }));
  const raw: Stretch[] = [];
  const pts = resampleRoute(route, SAMPLE_STEP_M);
  pts.forEach((p, i) => {
    const heading = bearingAt(route, p.s, 40);
    const q = plane.xy(p.lat, p.lon);
    let best: { dist: number; el: ReducedElement } | null = null;
    for (const w of ways) {
      for (let k = 0; k + 1 < w.line.length; k++) {
        const a = w.line[k] as XY;
        const b = w.line[k + 1] as XY;
        const n = nearestOnSegment(q, a, b);
        if (n.dist > MATCH_M || (best && n.dist >= best.dist)) continue;
        const way = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI;
        const diff = (((way - heading) % 180) + 180) % 180;
        if (Math.min(diff, 180 - diff) > MAX_TURN_DEG) continue;
        best = { dist: n.dist, el: w.el };
      }
    }
    const t = best?.el.tags;
    raw.push({
      fromM: i === 0 ? 0 : Math.round(p.s - SAMPLE_STEP_M / 2),
      toM: i === pts.length - 1 ? Math.round(route.length) : Math.round(p.s + SAMPLE_STEP_M / 2),
      name: t?.['name'] ?? null,
      highway: t?.['highway'] ?? null,
      surface: t?.['surface'] ?? null,
      smoothness: t?.['smoothness'] ?? null,
      lanes: parseLanes(t?.['lanes']),
      width: parseWidthM(t?.['width']),
      wayIds: best ? [best.el.id] : [],
      matched: best !== null,
    });
  });
  return mergeSlivers(raw, MIN_STRETCH_M);
}
