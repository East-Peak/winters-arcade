/** OSM evidence, not a survey: missing geometry never implies open land. */
import { readLocalMap } from './localMap';
import {
  bearingAt,
  joinRings,
  nearestOnLine,
  offsetPoint,
  pointAt,
  pointInRings,
  ringArea,
  sideOf,
  type Plane,
  type RouteLine,
  type Side,
  type XY,
} from './geo';

export const FRONTAGE_CLASSES = [
  'residential',
  'main-street/retail',
  'commercial/office-park',
  'industrial/warehouse',
  'school/park/green',
  'farmland/orchard/vineyard',
  'open/grassland',
  'woodland',
  'unknown',
] as const;
export type FrontageClass = (typeof FRONTAGE_CLASSES)[number];
export interface BuiltFeature {
  id: string;
  tags: Record<string, string>;
  rings: XY[][];
  lines: XY[][];
  areaM2: number;
  bounds: [number, number, number, number];
}
export interface BuildingEvidence {
  id: string;
  type: string;
  rings: XY[][];
  areaM2: number;
  levels: number | null;
  heightM: number | null;
}
export interface Frontage {
  class: FrontageClass;
  footprintsUnmapped: boolean;
  /** Distance from sampled route centerline to nearest footprint edge, within 40 m. */
  setbackM: number | null;
  buildingId: string | null;
  buildingType: string | null;
  buildingAreaM2: number | null;
  buildingLevels: number | null;
  buildingHeightM: number | null;
  landuse: string | null;
  treeCoverShare: number;
  treeRow: boolean;
  treePoints: number;
  parkingPoint: boolean;
  parkingShare: number;
  openFieldShare: number;
  evidence: string[];
}
export interface CharacterSegment {
  fromM: number;
  toM: number;
  left: Frontage;
  right: Frontage;
}
export interface CharacterRun {
  side: Side;
  fromM: number;
  toM: number;
  class: FrontageClass;
  footprintsUnmapped: boolean;
}
export interface CourseCharacter {
  schema: 1;
  warnings: string[];
  source: string;
  method: string;
  origin: { lat: number; lon: number };
  lengthM: number;
  shares: Record<FrontageClass, number>;
  segments: CharacterSegment[];
  runs: CharacterRun[];
  buildings: BuildingEvidence[];
  medianSetbackM: number | null;
  taggedLevels: { count: number; median: number | null };
  taggedHeightM: { count: number; median: number | null };
  summary: string;
}
const positive = (s: string | undefined): number | null => {
  if (!s || !/^\d+(?:\.\d+)?(?:\s*m)?$/.test(s)) return null;
  const n = parseFloat(s);
  return n > 0 ? n : null;
};
const median = (values: number[]): number | null => {
  values.sort((a, b) => a - b);
  const n = values.length;
  return n ? (values[Math.floor((n - 1) / 2)]! + values[Math.floor(n / 2)]!) / 2 : null;
};
const hasBuilding = (t: Record<string, string>) => !!t.building && t.building !== 'no';
const wood = (t: Record<string, string>) => t.natural === 'wood' || t.landuse === 'forest';
const open = (t: Record<string, string>) =>
  /^(meadow|grass|recreation_ground)$/.test(t.landuse ?? '') ||
  /^(grassland|heath|scrub)$/.test(t.natural ?? '');
const green = (t: Record<string, string>) =>
  /^(school|college|university|kindergarten|church|cathedral|chapel|temple|synagogue|mosque)$/.test(
    t.building ?? '',
  ) ||
  /^(school|college|university|place_of_worship)$/.test(t.amenity ?? '') ||
  /^(park|pitch|garden|playground|golf_course)$/.test(t.leisure ?? '');
const farm = (t: Record<string, string>) =>
  /^(farmland|farmyard|orchard|vineyard)$/.test(t.landuse ?? '');

/** Reuse the strict local-map parser, preserving source precision and all built tags. */
export interface BuiltMap {
  features: BuiltFeature[];
  warnings: string[];
}
export function parseLocalBuilt(xml: string, plane: Plane): BuiltMap {
  const warnings: string[] = [];
  const elements = readLocalMap(
    xml,
    (e) =>
      ['building', 'landuse', 'natural', 'leisure', 'amenity', 'shop', 'barrier'].some(
        (k) => !!e.tags[k],
      ),
    (message) => warnings.push(message),
  );
  const features = elements.flatMap((e): BuiltFeature[] => {
    const lines = e.selectionShapes.map((line) => line.map((p) => plane.xy(p.lat, p.lon)));
    const rings =
      e.type === 'relation'
        ? joinRings(
            ('members' in e ? e.members : []).map((m) =>
              m.geometry.map((p) => plane.xy(p.lat, p.lon)),
            ),
          )
        : lines.filter(
            (line) =>
              line.length > 3 && line[0]![0] === line.at(-1)![0] && line[0]![1] === line.at(-1)![1],
          );
    // Nested relations are not silently flattened into filled polygons.
    if (e.type === 'relation' && lines.length !== ('members' in e ? e.members.length : 0)) {
      warnings.push(`local built: skipped nested/node relation ${e.id}`);
      return [];
    }
    if (
      e.type === 'relation' &&
      e.tags.natural !== 'tree_row' &&
      rings.reduce((n, r) => n + r.length - 1, 0) !== lines.reduce((n, r) => n + r.length - 1, 0)
    ) {
      warnings.push(`local built: skipped unclosed relation ${e.id}`);
      return [];
    }
    if (hasBuilding(e.tags) && !rings.length)
      throw new Error(`local built: building ${e.id} has no closed footprint`);
    const pts = lines.flat();
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    // Nested inner rings subtract area; disjoint outer rings add it.
    const areaM2 = rings.reduce(
      (sum, ring, i) =>
        sum +
        ringArea(ring) *
          (rings.some((other, j) => i !== j && pointInRings(ring[0]!, [other])) ? -1 : 1),
      0,
    );
    return [
      {
        id: `osm:${e.type}/${e.id}`,
        tags: e.tags,
        lines,
        rings,
        areaM2,
        bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      },
    ];
  });
  return { features, warnings };
}

/** Uniform grid avoids scanning an entire city at every route sample. */
function featureIndex(features: BuiltFeature[]) {
  const cells = new Map<string, BuiltFeature[]>();
  for (const f of features) {
    const [x0, y0, x1, y1] = f.bounds;
    for (let x = Math.floor(x0 / 100); x <= Math.floor(x1 / 100); x++)
      for (let y = Math.floor(y0 / 100); y <= Math.floor(y1 / 100); y++) {
        const key = `${x},${y}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(f);
      }
  }
  return (p: XY): BuiltFeature[] => {
    const found = new Set<BuiltFeature>();
    for (let x = Math.floor((p[0] - 60) / 100); x <= Math.floor((p[0] + 60) / 100); x++)
      for (let y = Math.floor((p[1] - 60) / 100); y <= Math.floor((p[1] + 60) / 100); y++)
        for (const f of cells.get(`${x},${y}`) ?? []) found.add(f);
    return [...found].sort((a, b) => a.id.localeCompare(b.id));
  };
}
function building(f: BuiltFeature): BuildingEvidence {
  return {
    id: f.id,
    type: f.tags.building!,
    rings: f.rings,
    areaM2: f.areaM2,
    levels: positive(f.tags['building:levels']),
    heightM: positive(f.tags.height),
  };
}
function frontage(
  route: RouteLine,
  plane: Plane,
  fromM: number,
  toM: number,
  side: Side,
  features: BuiltFeature[],
): Frontage {
  const mid = (fromM + toM) / 2;
  const p = pointAt(route, mid),
    center = plane.xy(p.lat, p.lon),
    heading = bearingAt(route, mid, 2);
  const sites = [0.2, 0.5, 0.8].flatMap((t) => {
    const s = fromM + (toM - fromM) * t;
    return [8, 16, 28, 40].map((d) => {
      const q = offsetPoint(pointAt(route, s), bearingAt(route, s, 2), side, d);
      return plane.xy(q.lat, q.lon);
    });
  });
  const areas = features
    .map((f) => ({ f, hits: sites.filter((q) => pointInRings(q, f.rings)).length }))
    .filter((r) => r.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.f.areaM2 - b.f.areaM2 || a.f.id.localeCompare(b.f.id));
  const land = areas.find(({ f }) => !!f.tags.landuse)?.f.tags.landuse ?? null;
  const along = (q: XY) =>
    (q[0] - center[0]) * Math.sin((heading * Math.PI) / 180) +
    (q[1] - center[1]) * Math.cos((heading * Math.PI) / 180);
  const points = features.filter(
    (f) =>
      f.lines.length === 1 &&
      f.lines[0]!.length === 1 &&
      Math.abs(along(f.lines[0]![0]!)) <= (toM - fromM) / 2 &&
      sideOf(heading, center, f.lines[0]![0]!) === side &&
      sites.some((q) => Math.hypot(q[0] - f.lines[0]![0]![0], q[1] - f.lines[0]![0]![1]) <= 12),
  );
  const nearest = features
    .filter((f) => hasBuilding(f.tags))
    .map((f) => {
      const n = f.lines
        .map((line) => nearestOnLine(center, line))
        .sort((a, b) => a.dist - b.dist)[0]!;
      return { f, dist: pointInRings(center, f.rings) ? 0 : n.dist, at: n.at };
    })
    .filter(
      (r) =>
        r.dist <= 40 &&
        r.at &&
        Math.abs(along(r.at)) <= (toM - fromM) / 2 &&
        sideOf(heading, center, r.at) === side,
    )
    .sort((a, b) => a.dist - b.dist || a.f.id.localeCompare(b.f.id))[0];
  const b = nearest ? building(nearest.f) : null;
  const tags = nearest?.f.tags ?? {};
  const share = (predicate: (t: Record<string, string>) => boolean) =>
    sites.filter((q) => areas.some(({ f }) => predicate(f.tags) && pointInRings(q, f.rings)))
      .length / sites.length;
  const treeCoverShare = share(wood),
    openFieldShare = share(open),
    parkingShare = share((t) => t.amenity === 'parking');
  const present = (predicate: (t: Record<string, string>) => boolean) =>
    areas.some(({ f, hits }) => hits >= 3 && predicate(f.tags));
  let kind: FrontageClass = 'unknown';
  if (
    /^(house|detached|semidetached_house|terrace|residential|apartments|bungalow)$/.test(
      tags.building ?? '',
    )
  )
    kind = 'residential';
  else if (tags.shop || tags.building === 'retail') kind = 'main-street/retail';
  else if (/^(industrial|warehouse)$/.test(tags.building ?? '')) kind = 'industrial/warehouse';
  else if (green(tags)) kind = 'school/park/green';
  else if (/^(commercial|office)$/.test(tags.building ?? '')) kind = 'commercial/office-park';
  else if (points.some((f) => !!f.tags.shop)) kind = 'main-street/retail';
  else if (points.some((f) => green(f.tags))) kind = 'school/park/green';
  else if (present(green)) kind = 'school/park/green';
  else if (present((t) => !!t.shop)) kind = 'main-street/retail';
  else if (land === 'residential') kind = 'residential';
  else if (land === 'retail') kind = 'main-street/retail';
  else if (land === 'commercial') kind = 'commercial/office-park';
  else if (land === 'industrial') kind = 'industrial/warehouse';
  else if (present(farm)) kind = 'farmland/orchard/vineyard';
  else if (treeCoverShare >= 0.25) kind = 'woodland';
  else if (openFieldShare >= 0.25) kind = 'open/grassland';
  const rows = features.filter(
    (f) =>
      f.tags.natural === 'tree_row' &&
      f.lines.some((line) => sites.some((q) => nearestOnLine(q, line).dist <= 5)),
  );
  return {
    class: kind,
    footprintsUnmapped: kind === 'residential' && !b,
    setbackM: nearest?.dist ?? null,
    buildingId: b?.id ?? null,
    buildingType: b?.type ?? null,
    buildingAreaM2: b?.areaM2 ?? null,
    buildingLevels: b?.levels ?? null,
    buildingHeightM: b?.heightM ?? null,
    landuse: land,
    treePoints: points.filter((f) => f.tags.natural === 'tree').length,
    parkingPoint: points.some((f) => f.tags.amenity === 'parking'),
    treeCoverShare,
    treeRow: rows.length > 0,
    parkingShare,
    openFieldShare,
    evidence: [
      ...new Set([
        ...areas.map(({ f }) => f.id),
        ...points.map((f) => f.id),
        ...(b ? [b.id] : []),
        ...rows.map((f) => f.id),
      ]),
    ].sort(),
  };
}
export function buildCharacter(route: RouteLine, data: BuiltMap, plane: Plane): CourseCharacter {
  const { features, warnings } = data;
  // Callers must project features in this exact local plane.
  const origin = plane;
  if (!(route.length > 0)) throw new Error('local built: route has no length');
  const lookup = featureIndex(features),
    segments: CharacterSegment[] = [];
  for (let fromM = 0; fromM < route.length; fromM += 25) {
    const toM = Math.min(route.length, fromM + 25),
      p = pointAt(route, (fromM + toM) / 2);
    const nearby = lookup(plane.xy(p.lat, p.lon));
    segments.push({
      fromM,
      toM,
      left: frontage(route, plane, fromM, toM, 'left', nearby),
      right: frontage(route, plane, fromM, toM, 'right', nearby),
    });
  }
  const shares = Object.fromEntries(FRONTAGE_CLASSES.map((k) => [k, 0])) as Record<
    FrontageClass,
    number
  >;
  const runs: CharacterRun[] = [],
    ids = new Set<string>(),
    setbacks: { value: number; weight: number }[] = [];
  for (const side of ['left', 'right'] as const) {
    let last: CharacterRun | undefined;
    for (const s of segments) {
      const f = s[side],
        length = s.toM - s.fromM;
      shares[f.class] += length / (2 * route.length);
      if (f.buildingId) ids.add(f.buildingId);
      if (f.setbackM !== null) setbacks.push({ value: f.setbackM, weight: length });
      if (last && last.class === f.class && last.footprintsUnmapped === f.footprintsUnmapped)
        last.toM = s.toM;
      else {
        last = {
          side,
          fromM: s.fromM,
          toM: s.toM,
          class: f.class,
          footprintsUnmapped: f.footprintsUnmapped,
        };
        runs.push(last);
      }
    }
  }
  const buildings = features
    .filter((f) => ids.has(f.id))
    .map(building)
    .sort((a, b) => a.id.localeCompare(b.id));
  const levels = buildings.flatMap((b) => (b.levels === null ? [] : [b.levels]));
  const heights = buildings.flatMap((b) => (b.heightM === null ? [] : [b.heightM]));
  setbacks.sort((a, b) => a.value - b.value);
  const halfWeight = setbacks.reduce((s, v) => s + v.weight, 0) / 2;
  let weight = 0;
  const medianSetbackM = setbacks.find((v) => (weight += v.weight) >= halfWeight)?.value ?? null;
  const summary = Object.entries(shares)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`)
    .join('; ');
  return {
    schema: 1,
    warnings,
    source: 'Map data © OpenStreetMap contributors, ODbL 1.0; local California extract',
    method:
      '25 m bins, both sides weighted by route distance; 12 strip probes per side at 8/16/28/40 m from centerline. Nearest footprint edge within 40 m at bin midpoint, with its closest point along the bin. Point amenities/trees count within 12 m of a probe and along the bin; point presence does not imply area cover. Setback is centerline distance, not surveyed curb setback. Classes are tag-based heuristics; retail does not prove continuous storefronts. Unknown is not open land. Levels are not converted to height.',
    origin: { lat: origin.lat0, lon: origin.lon0 },
    lengthM: route.length,
    shares,
    segments,
    runs,
    buildings,
    medianSetbackM,
    taggedLevels: { count: levels.length, median: median(levels) },
    taggedHeightM: { count: heights.length, median: median(heights) },
    summary,
  };
}
