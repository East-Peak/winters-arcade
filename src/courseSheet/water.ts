/** Named water within a kilometer of the route (OpenStreetMap), merged by water body. */
import {
  joinRings,
  nearestOnLine,
  pointInRings,
  resampleRoute,
  ringArea,
  bearingAt,
  type Plane,
  type RouteLine,
  type XY,
} from './geo';
import type { ReducedElement } from './overpass';

export const WATER_RANGE_M = 1000;
/** Unnamed water smaller than this is a pond or a puddle, not scenery. */
export const MIN_UNNAMED_AREA_M2 = 20000;

export function waterQuery(line: string): string {
  const a = `around:${WATER_RANGE_M},${line}`;
  return (
    `[out:json][timeout:180];(way["natural"="water"](${a});rel["natural"="water"](${a});` +
    `way["waterway"~"^(river|canal)$"](${a});way["natural"="coastline"](${a}););out tags geom;`
  );
}

interface Feature {
  id: string;
  name: string | null;
  kind: string;
  area: boolean;
  /** Rings (closed) for areas, polylines otherwise. */
  shapes: XY[][];
  areaM2: number;
}

function toFeature(el: ReducedElement, plane: Plane): Feature | null {
  const t = el.tags;
  const xy = (g: [number, number][]): XY[] => g.map(([la, lo]) => plane.xy(la, lo));
  let kind: string;
  let area = false;
  if (t['natural'] === 'water') {
    kind = t['water'] ?? 'water';
    area = true;
  } else if (t['waterway']) kind = t['waterway'];
  else if (t['natural'] === 'coastline') kind = 'coastline';
  else return null;
  let shapes: XY[][] = [];
  let areaM2 = 0;
  if (el.type === 'way' && el.geom) {
    shapes = [xy(el.geom)];
  } else if (el.type === 'relation' && el.members) {
    const ring = (role: string): XY[][] =>
      joinRings(
        el.members
          ?.filter((m) => m.role === role || (role === 'outer' && m.role === ''))
          .map((m) => xy(m.geom)) ?? [],
      );
    const outer = ring('outer');
    shapes = [...outer, ...ring('inner')];
    areaM2 = Math.max(0, ...outer.map(ringArea));
  }
  if (shapes.length === 0) return null;
  if (area && el.type === 'way') {
    const g = shapes[0] as XY[];
    const closed =
      g.length > 3 &&
      (g[0] as XY)[0] === (g[g.length - 1] as XY)[0] &&
      (g[0] as XY)[1] === (g[g.length - 1] as XY)[1];
    if (!closed) area = false;
    else areaM2 = ringArea(g);
  }
  return { id: `${el.type[0]}${el.id}`, name: t['name'] ?? null, kind, area, shapes, areaM2 };
}

export interface WaterRow {
  readonly name: string | null;
  readonly kind: string;
  /** Closest approach to the route, in metres (0 where the route runs through it). */
  readonly nearestM: number;
  /** Route metres at that closest approach. */
  readonly atM: number;
  readonly side: 'left' | 'right' | 'on';
  /** Route metres where the water first and last comes within a kilometer. */
  readonly fromM: number;
  readonly toM: number;
  /** Each separate run of road (gaps over 500 m split them) with the water in range. */
  readonly spans: readonly (readonly [number, number])[];
  readonly ids: readonly string[];
}

/** Splits sorted route metres into runs wherever the gap exceeds 500 m. */
function runs(sorted: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s - last[1] <= 500) last[1] = s;
    else out.push([s, s]);
  }
  return out;
}

export function buildWater(
  route: RouteLine,
  plane: Plane,
  elements: readonly ReducedElement[],
): WaterRow[] {
  const samples = resampleRoute(route, 100).map((p) => ({
    s: p.s,
    xy: plane.xy(p.lat, p.lon),
    heading: bearingAt(route, p.s, 50),
  }));
  const groups = new Map<string, Feature[]>();
  for (const el of elements) {
    const f = toFeature(el, plane);
    if (!f) continue;
    if (!f.name && f.kind !== 'coastline') {
      if (!f.area || f.areaM2 < MIN_UNNAMED_AREA_M2) continue;
    }
    const key =
      f.kind === 'coastline' && !f.name ? 'coastline' : f.name ? `${f.name}|${f.kind}` : f.id;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const rows: WaterRow[] = [];
  for (const feats of groups.values()) {
    let best: { dist: number; s: number; side: WaterRow['side'] } | null = null;
    let from = Infinity;
    let to = -Infinity;
    const near: number[] = [];
    for (const smp of samples) {
      let d = Infinity;
      let side: WaterRow['side'] = 'on';
      for (const f of feats) {
        if (
          f.area &&
          pointInRings(
            smp.xy,
            f.shapes.filter((r) => r.length > 3),
          )
        ) {
          d = 0;
          side = 'on';
          break;
        }
        for (const sh of f.shapes) {
          const n = nearestOnLine(smp.xy, sh);
          if (n.at && n.dist < d) {
            d = n.dist;
            const hx = Math.sin((smp.heading * Math.PI) / 180);
            const hy = Math.cos((smp.heading * Math.PI) / 180);
            side = hx * (n.at[1] - smp.xy[1]) - hy * (n.at[0] - smp.xy[0]) > 0 ? 'left' : 'right';
          }
        }
      }
      if (d > WATER_RANGE_M) continue;
      from = Math.min(from, smp.s);
      to = Math.max(to, smp.s);
      near.push(smp.s);
      if (!best || d < best.dist) best = { dist: d, s: smp.s, side };
    }
    if (!best) continue;
    const first = feats[0] as Feature;
    rows.push({
      name: first.name,
      kind: first.kind,
      nearestM: Math.round(best.dist),
      atM: Math.round(best.s),
      side: best.side,
      fromM: Math.round(from),
      toM: Math.round(to),
      spans: runs(near).map(([a, b]) => [Math.round(a), Math.round(b)] as const),
      ids: feats.map((f) => f.id).sort(),
    });
  }
  return rows.sort(
    (a, b) =>
      a.atM - b.atM ||
      Number(a.name === null) - Number(b.name === null) ||
      (a.name ?? '').localeCompare(b.name ?? ''),
  );
}
