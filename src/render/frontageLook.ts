import type {
  BuiltFeature,
  CharacterRun,
  CourseCharacter,
  FrontageClass,
} from '../courseSheet/character';
import {
  bearingAt,
  locateOnRoute,
  makePlane,
  nearestOnLine,
  pointInRings,
  type RouteLine,
  type XY,
} from '../courseSheet/geo';

export const FRONTAGE_COURSES = [
  'cats-hill-classic',
  'watsonville',
  'berkeley-streets-criterium',
  'santa-cruz-classic-criterium',
  'cal-aggie-criterium',
  'sgw-land-park-criterium',
  'winters-criterium',
  'early-birds',
  'helen-pool-fourth-of-july-criterium',
  'nevada-city',
  'oakland-grand-prix',
  'sand-city-criterium',
  'pine-flat',
] as const;
export interface MappedBuilding {
  id: string;
  atM: number;
  lateral: number;
  /** Rotation relative to the original road tangent, transferred to the compiled route. */
  yaw: number;
  width: number;
  depth: number;
  height: number;
  class: FrontageClass;
  facility?: 'parkPond' | 'parkField';
}
export interface FrontageLook {
  source: string;
  runs: CharacterRun[];
  buildings: MappedBuilding[];
}
export function frontageAt(data: FrontageLook, atM: number, side: number): FrontageClass {
  return (
    data.runs.find((r) => r.side === (side < 0 ? 'left' : 'right') && atM >= r.fromM && atM < r.toM)
      ?.class ?? 'unknown'
  );
}
/** Offline only. All closed buildings within 40 m, not just the sampled nearest ones.
 * Boxes follow the longest footprint edge. Heights default to 3 m; no tagged height is invented.
 * Runtime keeps surveyed offsets/orientation relative to the rounded/compressed game road.
 */
function intersects(a: XY, b: XY, c: XY, d: XY): boolean {
  const cross = (p: XY, q: XY, r: XY) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return (
    Math.max(a[0], b[0]) >= Math.min(c[0], d[0]) &&
    Math.max(c[0], d[0]) >= Math.min(a[0], b[0]) &&
    Math.max(a[1], b[1]) >= Math.min(c[1], d[1]) &&
    Math.max(c[1], d[1]) >= Math.min(a[1], b[1]) &&
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0
  );
}
export function compileFrontage(
  character: CourseCharacter,
  features: BuiltFeature[],
  route: RouteLine,
): FrontageLook {
  const plane = makePlane(character.origin.lat, character.origin.lon);
  const line = route.pts.map((p) => plane.xy(p.lat, p.lon));
  const data: FrontageLook = { source: character.source, runs: character.runs, buildings: [] };
  for (const f of features
    .filter(
      (f) =>
        (f.tags.building && f.tags.building !== 'no') ||
        f.tags.leisure === 'pitch' ||
        (f.tags.natural === 'water' && f.tags.water === 'pond'),
    )
    .sort((a, b) => a.id.localeCompare(b.id))) {
    const pts = f.rings.flat();
    if (!pts.length) continue;
    // Segment-to-segment distance, including long walls parallel to the road.
    const near =
      pts.some((p) => nearestOnLine(p, line).dist <= 40) ||
      line.some((p) => f.rings.some((r) => nearestOnLine(p, r).dist <= 40));
    if (
      !near &&
      !f.rings.some((r) =>
        r.slice(1).some((p, i) => line.slice(1).some((q, j) => intersects(r[i]!, p, line[j]!, q))),
      )
    )
      continue;
    if (!f.tags.building && f.tags.leisure !== 'pitch') {
      // Small inscribed tiles follow the mapped water/pitch (including islands), not its
      // bounding rectangle. Each transfers through its own route tangent, so a rounded
      // game corner cannot drag one giant water box across the racing surface.
      const step = 12,
        half = 5.9;
      for (let x = f.bounds[0]; x < f.bounds[2]; x += step)
        for (let y = f.bounds[1]; y < f.bounds[3]; y += step) {
          if (
            ![
              [0, 0],
              [-half, -half],
              [-half, half],
              [half, -half],
              [half, half],
            ].every(([dx, dy]) => pointInRings([x + dx!, y + dy!], f.rings))
          )
            continue;
          const square: XY[] = [
            [x - half, y - half],
            [x + half, y - half],
            [x + half, y + half],
            [x - half, y + half],
          ];
          // Corner samples alone miss narrow islands or a concave shoreline cutting the tile.
          if (
            f.rings.some(
              (r) =>
                r.some((p) => Math.abs(p[0] - x) < half && Math.abs(p[1] - y) < half) ||
                r
                  .slice(1)
                  .some((p, i) =>
                    square.some((q, j) => intersects(r[i]!, p, q, square[(j + 1) % 4]!)),
                  ),
            )
          )
            continue;
          const location = locateOnRoute(route, plane, plane.ll(x, y));
          if (location.dist > 160) continue;
          data.buildings.push({
            id: `${f.id}:${x}:${y}`,
            facility: f.tags.leisure === 'pitch' ? 'parkField' : 'parkPond',
            atM: location.s,
            lateral: (location.side === 'left' ? -1 : 1) * location.dist,
            yaw: (bearingAt(route, location.s, 1) * Math.PI) / 180,
            width: half * 2,
            depth: half * 2,
            height: 0.06,
            class: 'school/park/green',
          });
        }
      continue;
    }
    const edges = f.rings.flatMap((r) =>
      r.slice(1).map((p, i) => ({ dx: p[0] - r[i]![0], dy: p[1] - r[i]![1] })),
    );
    const e = edges.sort((a, b) => Math.hypot(b.dx, b.dy) - Math.hypot(a.dx, a.dy))[0]!;
    const angle = Math.atan2(e.dy, e.dx),
      c = Math.cos(angle),
      s = Math.sin(angle);
    const xs = pts.map((p) => p[0] * c + p[1] * s),
      zs = pts.map((p) => -p[0] * s + p[1] * c);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2,
      z = (Math.min(...zs) + Math.max(...zs)) / 2;
    const location = locateOnRoute(route, plane, plane.ll(x * c - z * s, x * s + z * c));
    const side = location.side === 'left' ? -1 : 1;
    const kind = f.tags.building;
    const facility = kind ? undefined : f.tags.leisure === 'pitch' ? 'parkField' : 'parkPond';
    const cls: FrontageClass = /house|residential|apartments|detached|bungalow/.test(kind!)
      ? 'residential'
      : /retail/.test(kind!)
        ? 'main-street/retail'
        : /industrial|warehouse/.test(kind!)
          ? 'industrial/warehouse'
          : frontageAt(data, location.s, side);
    const height = Number(f.tags.height?.replace(/\s*m$/, ''));
    data.buildings.push({
      id: f.id,
      ...(facility && { facility }),
      atM: location.s,
      lateral: side * location.dist,
      yaw: angle + (bearingAt(route, location.s, 1) * Math.PI) / 180,
      width: Math.max(...xs) - Math.min(...xs),
      depth: Math.max(...zs) - Math.min(...zs),
      height: height > 0 ? Math.min(height, 40) : 3,
      class: cls,
    });
  }
  return data;
}
