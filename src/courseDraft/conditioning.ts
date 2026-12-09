import type { CoursePoint } from '../track/types';
import type { RoadFile } from './types';

interface Point {
  x: number;
  y: number;
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const toSegment = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy) || 0),
  );
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
};
function planar(points: readonly CoursePoint[]): Point[] {
  const degree = (Math.PI * 6371008.8) / 180;
  const first = points[0]!;
  return points.map((p) => ({
    x: (p.lon - first.lon) * degree * Math.cos((first.lat * Math.PI) / 180),
    y: (p.lat - first.lat) * degree,
  }));
}

/** Remove redundant samples and small zigs, never spending more than 1.5 m or 0.5%.
 * Retained vertices keep their anchors; merged zigs interpolate them. The sampled profile is untouched.
 */
export function conditionRoad(road: RoadFile): RoadFile {
  const original = road.vertices ?? road.points;
  const xy = planar(original);
  const repeatedEnd = distance(xy[0]!, xy.at(-1)!) < 0.5;
  const n = xy.length - (repeatedEnd ? 1 : 0);
  const keep = Array.from({ length: n }, (_, i) => i);
  const originalLength = xy.slice(0, n).reduce((s, p, i) => s + distance(p, xy[(i + 1) % n]!), 0);
  let length = originalLength;
  while (keep.length > 3) {
    let best = -1,
      bestError = Infinity,
      bestLoss = 0;
    // Keep the lap origin: deleting a collinear start would rotate every game anchor.
    for (let j = 1; j < keep.length; j++) {
      const a = keep[(j + keep.length - 1) % keep.length]!,
        b = keep[j]!,
        c = keep[(j + 1) % keep.length]!;
      const loss = distance(xy[a]!, xy[b]!) + distance(xy[b]!, xy[c]!) - distance(xy[a]!, xy[c]!);
      if (originalLength - length + loss > originalLength * 0.005) continue;
      let error = 0;
      for (let i = (a + 1) % n; i !== c; i = (i + 1) % n)
        error = Math.max(error, toSegment(xy[i]!, xy[a]!, xy[c]!));
      // A chord within this tolerance of every original vertex also bounds the entire
      // original subchain. Its continuous projection covers the chord in the reverse direction.
      if (error <= 1.5 && error < bestError) {
        best = j;
        bestError = error;
        bestLoss = loss;
      }
    }
    if (best < 0) break;
    keep.splice(best, 1);
    length -= bestLoss;
  }
  const vertices = keep.map((i) => original[i]!);
  // A sub-3 m zig can need a midpoint rather than removal of either endpoint.
  // Check only its replaced subchain, in both directions, with a sampling margin.
  const within = (from: Point[], to: Point[]) =>
    from.slice(1).every((end, i) => {
      const start = from[i]!;
      const steps = Math.max(1, Math.ceil(distance(start, end) / 0.1));
      for (let k = 0; k <= steps; k++) {
        const p = {
          x: start.x + ((end.x - start.x) * k) / steps,
          y: start.y + ((end.y - start.y) * k) / steps,
        };
        if (Math.min(...to.slice(1).map((b, j) => toSegment(p, to[j]!, b))) > 1.45) return false;
      }
      return true;
    });
  for (let i = 1; i < vertices.length - 2; i++) {
    const current = planar([original[0]!, ...vertices]).slice(1);
    if (distance(current[i]!, current[i + 1]!) >= 3) continue;
    const a = vertices[i]!,
      b = vertices[i + 1]!;
    const midpoint = {
      ...a,
      m: (a.m + b.m) / 2,
      lon: (a.lon + b.lon) / 2,
      lat: (a.lat + b.lat) / 2,
      ele: (a.ele + b.ele) / 2,
    };
    const merged = planar([original[0]!, midpoint])[1]!;
    const candidate = [current[i - 1]!, merged, current[i + 2]!];
    const subchain = xy.slice(keep[i - 1]!, keep[i + 2]! + 1);
    const loss =
      distance(current[i - 1]!, current[i]!) +
      distance(current[i]!, current[i + 1]!) +
      distance(current[i + 1]!, current[i + 2]!) -
      distance(candidate[0]!, merged) -
      distance(merged, candidate[2]!);
    if (
      originalLength - length + loss > originalLength * 0.005 ||
      !within(subchain, candidate) ||
      !within(candidate, subchain)
    )
      continue;
    vertices.splice(i, 2, midpoint);
    keep.splice(i + 1, 1);
    length -= loss;
  }
  return { ...road, vertices: [...vertices, { ...vertices[0]!, m: road.length_m }] };
}

export interface TurnGroup {
  indices: number[];
  turn: number;
  available: number;
  room: number[];
}
/** Nearby vertices describe one street junction, including across the lap seam.
 * Keep the traced shape: replacing a broad bevel by its line intersection can move it meters.
 */
export function turnGroups(
  points: readonly Point[],
  turns: readonly number[],
  sameDirection: boolean,
): TurnGroup[] {
  const n = points.length;
  const lengths = points.map((p, i) => distance(p, points[(i + 1) % n]!));
  // Start after the longest straight, so grouping is independent of the GPX lap seam.
  const start = (lengths.indexOf(Math.max(...lengths)) + 1) % n;
  const groups: TurnGroup[] = [];
  const span = (group: TurnGroup) =>
    group.indices.slice(0, -1).reduce((sum, i) => sum + lengths[i]!, 0);
  const canJoin = (a: TurnGroup, b: TurnGroup) => {
    const last = a.indices.at(-1)!,
      first = b.indices[0]!;
    const gap = lengths[last]!;
    const sameSign = Math.sign(a.turn) === Math.sign(b.turn);
    const compatible =
      sameSign ||
      (!sameDirection && (gap <= 4 || (gap <= 10 && Math.abs(a.turn + b.turn) <= Math.PI / 6)));
    const gentle =
      sameSign &&
      Math.abs(turns[last]!) <= Math.PI / 6 &&
      Math.abs(turns[first]!) <= Math.PI / 6 &&
      gap <= 30;
    const hairpin =
      !sameDirection &&
      [...a.indices, ...b.indices].some((k) => Math.abs(turns[k]!) >= (Math.PI * 170) / 180);
    return (
      (span(a) + gap + span(b) <= 25 || gentle) &&
      compatible &&
      (Math.abs(a.turn + b.turn) <= (Math.PI * 190) / 180 || hairpin)
    );
  };
  const join = (a: TurnGroup, b: TurnGroup) => {
    a.indices.push(...b.indices);
    a.turn += b.turn;
  };
  for (let j = 0; j < n; j++) {
    const i = (start + j) % n;
    const next = { indices: [i], turn: turns[i]!, available: 0, room: [] };
    const last = groups.at(-1);
    if (last && canJoin(last, next)) join(last, next);
    else groups.push(next);
  }
  if (groups.length > 1 && canJoin(groups.at(-1)!, groups[0]!)) {
    const last = groups.pop()!;
    join(last, groups[0]!);
    groups[0] = last;
  }
  for (const group of groups) {
    const first = group.indices[0]!,
      last = group.indices.at(-1)!;
    const span = group.indices.slice(0, -1).reduce((sum, i) => sum + lengths[i]!, 0);
    let incoming = lengths[(first + n - 1) % n]!,
      outgoing = lengths[last]!;
    if (!sameDirection) {
      // A gentle opposing approach or exit still supplies road to this junction.
      // Borrow only across the adjacent gentle group, never across another sharp turn.
      const adjacentRoom = (index: number, gap: number, entrance: boolean) => {
        const adjacent = groups.find((g) => g.indices.includes(index))!;
        if (
          adjacent === group ||
          gap > 25 ||
          Math.sign(adjacent.turn) === Math.sign(group.turn) ||
          Math.abs(adjacent.turn) < 1e-6 ||
          Math.abs(adjacent.turn) > Math.PI / 6 ||
          adjacent.indices.some((i) => Math.abs(turns[i]!) > Math.PI / 6)
        )
          return 0;
        const extent = adjacent.indices.slice(0, -1).reduce((sum, i) => sum + lengths[i]!, 0);
        if (extent > 30) return 0;
        const edge = entrance
          ? lengths[(adjacent.indices[0]! + n - 1) % n]!
          : lengths[adjacent.indices.at(-1)!]!;
        return extent + edge;
      };
      incoming += adjacentRoom((first + n - 1) % n, incoming, true);
      outgoing += adjacentRoom((last + 1) % n, outgoing, false);
    }
    group.available = Math.min(incoming, outgoing) + span;
    let along = 0;
    group.room = group.indices.map((i) => {
      const room = Math.min(incoming + along, outgoing + span - along);
      along += lengths[i]!;
      return room;
    });
  }
  return groups;
}
