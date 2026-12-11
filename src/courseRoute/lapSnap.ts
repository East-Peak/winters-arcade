import { makePlane, nearestOnSegment, type LatLon, type XY } from '../courseSheet/geo';
import { readLocalMap } from '../courseSheet/localMap';

/** Mapped classes a race can use. Footways, motorways and tracks are never snapped to. */
export const SNAP_CLASSES = [
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
];
export interface Road {
  id: number;
  name: string;
  highway: string;
  geometry: LatLon[];
}
/** Drivable ways from a local OpenStreetMap extract. No network: the file is read as given. */
export function roadsFromMap(xml: string): Road[] {
  return readLocalMap(
    xml,
    (e) =>
      e.type === 'way' &&
      SNAP_CLASSES.includes(e.tags['highway'] ?? '') &&
      e.tags['area'] !== 'yes',
  ).flatMap((e) =>
    'geometry' in e
      ? [
          {
            id: e.id,
            name: e.tags['name'] ?? '',
            highway: e.tags['highway']!,
            geometry: e.geometry,
          },
        ]
      : [],
  );
}

/** A vertex farther than this from every mapped road is left where the ride put it. */
const REACH_M = 12;
/** Keep the previous way unless another is clearly closer, so parallel streets do not flip-flop. */
const STICKY_M = 4;

export function snapToRoads<T extends LatLon>(points: readonly T[], roads: readonly Road[]) {
  if (!points.length) throw new Error('nothing to snap');
  const plane = makePlane(points[0]!.lat, points[0]!.lon);
  const segments = roads.flatMap((road) =>
    road.geometry.slice(1).map((b, i) => {
      const a = road.geometry[i]!;
      return { road, a: plane.xy(a.lat, a.lon), b: plane.xy(b.lat, b.lon) };
    }),
  );
  const used = new Map<number, Road>();
  let previous: number | undefined;
  let snapped = 0;
  let total = 0;
  let max = 0;
  const out = points.map((p) => {
    const q = plane.xy(p.lat, p.lon);
    let best: { dist: number; at: XY; road: Road } | undefined;
    let sticky: typeof best;
    for (const s of segments) {
      if (
        q[0] < Math.min(s.a[0], s.b[0]) - REACH_M ||
        q[0] > Math.max(s.a[0], s.b[0]) + REACH_M ||
        q[1] < Math.min(s.a[1], s.b[1]) - REACH_M ||
        q[1] > Math.max(s.a[1], s.b[1]) + REACH_M
      )
        continue;
      const hit = nearestOnSegment(q, s.a, s.b);
      if (hit.dist > REACH_M) continue;
      const found = { dist: hit.dist, at: hit.at, road: s.road };
      if (!best || found.dist < best.dist) best = found;
      if (s.road.id === previous && (!sticky || found.dist < sticky.dist)) sticky = found;
    }
    const chosen = sticky && best && sticky.dist <= best.dist + STICKY_M ? sticky : best;
    if (!chosen) {
      previous = undefined;
      return p;
    }
    previous = chosen.road.id;
    used.set(chosen.road.id, chosen.road);
    snapped++;
    total += chosen.dist;
    max = Math.max(max, chosen.dist);
    return { ...p, ...plane.ll(chosen.at[0], chosen.at[1]) };
  });
  const first = points[0]!;
  const closed =
    points.length > 2 && first.lat === points.at(-1)!.lat && first.lon === points.at(-1)!.lon;
  if (closed) out[out.length - 1] = { ...out[0]! };
  return {
    points: out as T[],
    snappedFraction: snapped / points.length,
    meanOffsetM: snapped ? total / snapped : 0,
    maxOffsetM: max,
    ways: [...used.values()]
      .sort((a, b) => a.id - b.id)
      .map(({ id, name, highway }) => ({ id, name, highway })),
  };
}

export interface ConfidenceInput {
  lapLengthsM: readonly number[];
  closureGapM: number;
  /** Undefined when no map was supplied. */
  snappedFraction: number | undefined;
}
export type Confidence = { level: 'high' | 'medium' | 'low'; reasons: string[] };
/** Plain rules, stated in the report: more laps, steadier laps, a tight seam, and a road to hold it to. */
export function rideConfidence(i: ConfidenceInput): Confidence {
  const n = i.lapLengthsM.length;
  const mean = i.lapLengthsM.reduce((a, b) => a + b, 0) / n;
  const spread =
    n > 1 ? Math.sqrt(i.lapLengthsM.reduce((a, l) => a + (l - mean) ** 2, 0) / n) / mean : 0;
  const reasons: string[] = [];
  let low = false;
  let high = true;
  if (n < 3) {
    reasons.push(`only ${n} lap${n === 1 ? '' : 's'} found; nothing to average`);
    low = n < 2 || low;
    high = false;
  }
  if (n >= 3 && n < 5) high = false;
  if (spread > 0.03) {
    reasons.push(`lap lengths vary by ${(spread * 100).toFixed(1)} percent`);
    low = true;
  } else if (spread > 0.01) high = false;
  if (i.closureGapM > 10) {
    reasons.push(`lap seam open by ${i.closureGapM.toFixed(0)} m`);
    low = true;
  }
  if (i.snappedFraction === undefined) {
    reasons.push('no mapped roads supplied; shape is the ride alone');
    high = false;
  } else if (i.snappedFraction < 0.6) {
    reasons.push(
      `only ${(i.snappedFraction * 100).toFixed(0)} percent of the lap lies on a mapped road`,
    );
    low = true;
  } else if (i.snappedFraction < 0.9) high = false;
  return { level: low ? 'low' : high ? 'high' : 'medium', reasons };
}
