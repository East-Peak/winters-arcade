/** Plain geometry for the course sheet: distances, bearings, the route as a line, polygons. */
export interface LatLon {
  readonly lat: number;
  readonly lon: number;
}
export type XY = readonly [number, number];
export type Side = 'left' | 'right';

const EARTH_M = 6371008.8;
const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

export function haversineM(a: LatLon, b: LatLon): number {
  const p1 = rad(a.lat);
  const p2 = rad(b.lat);
  const h =
    Math.sin((p2 - p1) / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(h));
}

/** Compass bearing from a to b, degrees clockwise from north, 0 to 360. */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const p1 = rad(a.lat);
  const p2 = rad(b.lat);
  const dl = rad(b.lon - a.lon);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export interface RouteLine {
  readonly pts: readonly LatLon[];
  /** Cumulative distance in metres at each point. */
  readonly cum: readonly number[];
  readonly length: number;
}

export function makeRoute(pts: readonly LatLon[]): RouteLine {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push((cum[i - 1] as number) + haversineM(pts[i - 1] as LatLon, pts[i] as LatLon));
  }
  return { pts, cum, length: cum[cum.length - 1] as number };
}

/** The position `s` metres along the route (clamped to its ends). */
export function pointAt(route: RouteLine, s: number): LatLon {
  const at = Math.max(0, Math.min(route.length, s));
  let lo = 0;
  let hi = route.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((route.cum[mid] as number) <= at) lo = mid;
    else hi = mid;
  }
  const a = route.pts[lo] as LatLon;
  const b = route.pts[hi] as LatLon;
  const span = (route.cum[hi] as number) - (route.cum[lo] as number) || 1;
  const t = (at - (route.cum[lo] as number)) / span;
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
}

export interface RoutePoint extends LatLon {
  readonly s: number;
}

/** A point every `step` metres from the start, plus the end if it is over a quarter step away. */
export function resampleRoute(route: RouteLine, step: number): RoutePoint[] {
  const out: RoutePoint[] = [];
  for (let i = 0; i * step <= route.length; i++) {
    out.push({ s: i * step, ...pointAt(route, i * step) });
  }
  const last = out[out.length - 1] as RoutePoint;
  if (route.length - last.s > step * 0.25)
    out.push({ s: route.length, ...pointAt(route, route.length) });
  return out;
}

/** Heading at `s`, read across a window `half` metres either side. */
export function bearingAt(route: RouteLine, s: number, half = 250): number {
  return bearingDeg(pointAt(route, s - half), pointAt(route, s + half));
}

/** The point `distM` metres to one side of a point travelling on `bearing`. */
export function offsetPoint(p: LatLon, bearing: number, side: Side, distM: number): LatLon {
  const b = rad(bearing + (side === 'left' ? -90 : 90));
  const dLat = (distM * Math.cos(b)) / 110574;
  const dLon = (distM * Math.sin(b)) / (111320 * Math.cos(rad(p.lat)));
  return { lat: p.lat + dLat, lon: p.lon + dLon };
}

/** Flat metres around an origin: fine over the few kilometers of a course. */
export interface Plane {
  readonly lat0: number;
  readonly lon0: number;
  xy(lat: number, lon: number): XY;
  ll(x: number, y: number): LatLon;
}

export function makePlane(lat0: number, lon0: number): Plane {
  const kx = 111320 * Math.cos(rad(lat0));
  const ky = 110574;
  return {
    lat0,
    lon0,
    xy: (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * ky],
    ll: (x, y) => ({ lat: lat0 + y / ky, lon: lon0 + x / kx }),
  };
}

export function nearestOnSegment(p: XY, a: XY, b: XY): { dist: number; at: XY; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t =
    len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  const at: XY = [a[0] + dx * t, a[1] + dy * t];
  return { dist: Math.hypot(at[0] - p[0], at[1] - p[1]), at, t };
}

/** Which side of a road heading `headingDeg` (from `from`) the point `to` lies on, in plane metres. */
export function sideOf(headingDeg: number, from: XY, to: XY): Side {
  const hx = Math.sin(rad(headingDeg));
  const hy = Math.cos(rad(headingDeg));
  return hx * (to[1] - from[1]) - hy * (to[0] - from[0]) > 0 ? 'left' : 'right';
}

/** Closest approach of a point to a polyline. */
export function nearestOnLine(p: XY, line: readonly XY[]): { dist: number; at: XY | null } {
  let best: { dist: number; at: XY | null } = { dist: Infinity, at: null };
  for (let i = 0; i + 1 < line.length; i++) {
    const n = nearestOnSegment(p, line[i] as XY, line[i + 1] as XY);
    if (n.dist < best.dist) best = { dist: n.dist, at: n.at };
  }
  return best;
}

export interface Located {
  readonly dist: number;
  /** Metres along the route to the closest approach. */
  readonly s: number;
  /** Which side of the route's direction of travel the point lies on. */
  readonly side: Side;
}

/** Where a point sits against the route: how far, how far along, and on which side. */
export function locateOnRoute(route: RouteLine, plane: Plane, p: LatLon): Located {
  const q = plane.xy(p.lat, p.lon);
  let best: Located = { dist: Infinity, s: 0, side: 'left' };
  for (let i = 0; i + 1 < route.pts.length; i++) {
    const a = route.pts[i] as LatLon;
    const b = route.pts[i + 1] as LatLon;
    const A = plane.xy(a.lat, a.lon);
    const B = plane.xy(b.lat, b.lon);
    const n = nearestOnSegment(q, A, B);
    if (n.dist < best.dist) {
      const cross = (B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0]);
      const span = (route.cum[i + 1] as number) - (route.cum[i] as number);
      best = {
        dist: n.dist,
        s: (route.cum[i] as number) + n.t * span,
        side: cross > 0 ? 'left' : 'right',
      };
    }
  }
  return best;
}

/** Even-odd test across all rings, so inner rings cut holes. */
export function pointInRings(p: XY, rings: readonly (readonly XY[])[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as XY;
      const [xj, yj] = ring[j] as XY;
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

/** Joins member ways end to end into closed rings; pieces that never close are dropped. */
export function joinRings(ways: readonly (readonly XY[])[]): XY[][] {
  const same = (a: XY, b: XY): boolean => a[0] === b[0] && a[1] === b[1];
  const rings: XY[][] = [];
  const open = ways.filter((w) => w.length > 1).map((w) => [...w]);
  while (open.length > 0) {
    let cur = open.pop() as XY[];
    let grew = true;
    while (grew && !same(cur[0] as XY, cur[cur.length - 1] as XY)) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const w = open[i] as XY[];
        const head = cur[0] as XY;
        const tail = cur[cur.length - 1] as XY;
        if (same(w[0] as XY, tail)) cur = [...cur, ...w.slice(1)];
        else if (same(w[w.length - 1] as XY, tail)) cur = [...cur, ...[...w].reverse().slice(1)];
        else if (same(w[w.length - 1] as XY, head)) cur = [...w.slice(0, -1), ...cur];
        else if (same(w[0] as XY, head)) cur = [...[...w].reverse().slice(0, -1), ...cur];
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (cur.length > 3 && same(cur[0] as XY, cur[cur.length - 1] as XY)) rings.push(cur);
  }
  return rings;
}

/** Shoelace area of a ring in square metres (flat plane). */
export function ringArea(ring: readonly XY[]): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j] as XY)[0] * (ring[i] as XY)[1] - (ring[i] as XY)[0] * (ring[j] as XY)[1];
  }
  return Math.abs(sum) / 2;
}

export interface SamplePoint extends RoutePoint {
  readonly heading: number;
}

/** Route points every `step` metres, each with the heading read across 500 m around it. */
export function samplePoints(route: RouteLine, step: number): SamplePoint[] {
  return resampleRoute(route, step).map((p) => ({ ...p, heading: bearingAt(route, p.s) }));
}
