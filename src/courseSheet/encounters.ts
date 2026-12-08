/**
 * Where a feature meets the route. A route that loops or doubles back can pass the same place
 * more than once, and each pass is its own encounter with its own distance along the route,
 * distance from the road, side, and (where the road runs through an area) entry and exit.
 */
import {
  locateOnRoute,
  nearestOnSegment,
  pointInRings,
  resampleRoute,
  type LatLon,
  type Plane,
  type RouteLine,
  type XY,
} from './geo';

export interface Ctx {
  readonly route: RouteLine;
  readonly plane: Plane;
}
export type Side = 'left' | 'right' | 'on route';
export interface Place {
  readonly dist: number;
  /** Route metres at the closest approach, or where the route enters the area. */
  readonly s: number;
  readonly side: Side;
  readonly lat: number;
  readonly lon: number;
  /** Route metres where the route leaves the area it ran into. */
  readonly exitS: number | null;
}

/** Two passes closer together along the route than this are one encounter. */
const SAME_PASS_M = 500;
/** A shore the road follows may skip this far along the route and still be one encounter. */
const SHORE_GAP_M = 1000;

const cache = new WeakMap<RouteLine, { segs: [XY, XY][]; samples: { s: number; xy: XY }[] }>();
function geometry(ctx: Ctx): { segs: [XY, XY][]; samples: { s: number; xy: XY }[] } {
  let g = cache.get(ctx.route);
  if (!g) {
    const pts = ctx.route.pts.map((p) => ctx.plane.xy(p.lat, p.lon));
    g = {
      segs: pts.slice(1).map((b, i) => [pts[i] as XY, b]),
      samples: resampleRoute(ctx.route, 25).map((p) => ({
        s: p.s,
        xy: ctx.plane.xy(p.lat, p.lon),
      })),
    };
    cache.set(ctx.route, g);
  }
  return g;
}

/** One encounter per separate pass of the route that comes within `reach` metres of a point. */
export function pointEncounters(ctx: Ctx, p: LatLon, reach: number): Place[] {
  const { segs } = geometry(ctx);
  const q = ctx.plane.xy(p.lat, p.lon);
  const near = segs.map(([a, b], i) => {
    const n = nearestOnSegment(q, a, b);
    const cross = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
    const span = (ctx.route.cum[i + 1] as number) - (ctx.route.cum[i] as number);
    return {
      dist: n.dist,
      s: (ctx.route.cum[i] as number) + n.t * span,
      side: (cross > 0 ? 'left' : 'right') as Side,
    };
  });
  const minima = near.filter(
    (n, i) =>
      n.dist <= reach &&
      n.dist <= (near[i - 1]?.dist ?? Infinity) &&
      n.dist <= (near[i + 1]?.dist ?? Infinity),
  );
  const passes: typeof minima = [];
  for (const m of minima) {
    const last = passes[passes.length - 1];
    if (last && m.s - last.s < SAME_PASS_M) {
      if (m.dist < last.dist) passes[passes.length - 1] = m;
    } else passes.push(m);
  }
  return passes.map((m) => ({ ...m, lat: p.lat, lon: p.lon, exitS: null }));
}

/** One encounter per separate crossing of an area, or else per separate stretch of closest approach. */
export function shapeEncounters(
  ctx: Ctx,
  lines: readonly (readonly XY[])[],
  rings: readonly (readonly XY[])[],
  reach: number,
): Place[] {
  const { samples } = geometry(ctx);
  if (rings.length > 0) {
    const inside = samples.filter((q) => pointInRings(q.xy, rings));
    const runs: (typeof inside)[] = [];
    for (const q of inside) {
      const run = runs[runs.length - 1];
      if (run && q.s - (run[run.length - 1] as { s: number }).s <= 60) run.push(q);
      else runs.push([q]);
    }
    if (runs.length > 0) {
      return runs.map((run) => {
        const first = run[0] as { s: number; xy: XY };
        const at = ctx.plane.ll(first.xy[0], first.xy[1]);
        return {
          dist: 0,
          s: first.s,
          side: 'on route',
          lat: at.lat,
          lon: at.lon,
          exitS: (run[run.length - 1] as { s: number }).s,
        };
      });
    }
  }
  const hits: { dist: number; s: number; side: Side; lat: number; lon: number }[] = [];
  for (const g of [...lines, ...rings]) {
    for (let i = 0; i < g.length; i++) {
      const a = g[i] as XY;
      const b = g[i + 1] ?? a;
      const n = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 30));
      for (let k = 0; k < (i + 1 < g.length ? n : 1); k++) {
        const v: XY = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        const ll = ctx.plane.ll(v[0], v[1]);
        const l = locateOnRoute(ctx.route, ctx.plane, ll);
        if (l.dist <= reach) hits.push({ dist: l.dist, s: l.s, side: l.side, ...ll });
      }
    }
  }
  hits.sort((a, b) => a.s - b.s);
  const best: typeof hits = [];
  let prev = -Infinity;
  for (const h of hits) {
    if (h.s - prev > SHORE_GAP_M) best.push(h);
    else if (h.dist < (best[best.length - 1] as { dist: number }).dist) best[best.length - 1] = h;
    prev = h.s;
  }
  return best.map((h) => ({ ...h, exitS: null }));
}
