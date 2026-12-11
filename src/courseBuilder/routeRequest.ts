import { readLocalMap } from '../courseSheet/localMap.ts';
import { haversineM, makeRoute, type LatLon } from '../courseSheet/geo.ts';
import { coordinate } from '../courseRoute/route.ts';
export const ROAD_CLASSES = [
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
];
interface Leg {
  road?: string;
  via?: LatLon;
}
export interface RouteRequest {
  schema: 1;
  source: { url: string; date: string };
  startFinish: LatLon;
  direction: 'clockwise' | 'counterclockwise';
  lapCountHint: number;
  citedLengthM: number;
  toleranceFraction: number;
  allowedClasses?: string[];
  legs: Leg[];
}
export function parseRequest(value: unknown): RouteRequest {
  const r = value as RouteRequest;
  if (
    !r?.source?.url ||
    !/^https?:\/\//.test(r.source.url) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(r.source.date) ||
    !Number.isFinite(Date.parse(r.source.date))
  )
    throw Error('A dated source citation for the course shape is required; awaiting owner source');
  new URL(r.source.url);
  if (
    r.schema !== 1 ||
    !['clockwise', 'counterclockwise'].includes(r.direction) ||
    !Number.isInteger(r.lapCountHint) ||
    r.lapCountHint < 1 ||
    !Number.isFinite(r.citedLengthM) ||
    r.citedLengthM <= 0 ||
    !Number.isFinite(r.toleranceFraction) ||
    r.toleranceFraction < 0 ||
    r.toleranceFraction > 0.1
  )
    throw Error('Invalid direction, lap count, cited length or tolerance (maximum 10%)');
  coordinate(r.startFinish?.lat, r.startFinish?.lon);
  if (!Array.isArray(r.legs) || r.legs.length < 2 || r.legs.length > 100)
    throw Error('Supply 2–100 ordered roads and/or waypoints');
  for (const leg of r.legs) {
    if (
      !leg ||
      (!leg.road && !leg.via) ||
      (leg.road !== undefined && (typeof leg.road !== 'string' || !leg.road.trim()))
    )
      throw Error('Invalid route leg');
    if (leg.via) coordinate(leg.via.lat, leg.via.lon);
  }
  if (
    r.allowedClasses &&
    (!Array.isArray(r.allowedClasses) ||
      !r.allowedClasses.length ||
      r.allowedClasses.some((c) => !ROAD_CLASSES.includes(c)))
  )
    throw Error('Unsupported allowed road class');
  return r;
}
interface Edge {
  from: number;
  to: number;
  wayId: number;
  road: string;
  highway: string;
}
/** Exact OSM node topology, including coincident but unconnected bridge nodes. Never use straight-line connectors. */
export function buildRequestedRoute(value: unknown, xml: string) {
  const request = parseRequest(value);
  const classes = request.allowedClasses ?? ROAD_CLASSES;
  const nodes = new Map<number, LatLon>(),
    graph = new Map<number, Edge[]>();
  for (const way of readLocalMap(
    xml,
    (e) =>
      e.type === 'way' && classes.includes(e.tags['highway'] ?? '') && e.tags['area'] !== 'yes',
  )) {
    if (!('nodeIds' in way)) continue;
    way.nodeIds.forEach((id, i) => nodes.set(id, way.geometry[i]!));
    for (let i = 1; i < way.nodeIds.length; i++) {
      const a = way.nodeIds[i - 1]!,
        b = way.nodeIds[i]!;
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        const edges = graph.get(from) ?? [];
        edges.push({
          from,
          to,
          wayId: way.id,
          road: way.tags['name'] ?? '',
          highway: way.tags['highway']!,
        });
        graph.set(from, edges);
      }
    }
  }
  const snap = (p: LatLon) => {
    const near = [...nodes]
      .map(([id, q]) => ({ id, d: haversineM(p, q) }))
      .filter((n) => n.d <= 15)
      .sort((a, b) => a.d - b.d);
    if (!near.length || (near[1] && near[1].d - near[0]!.d < 0.1))
      throw Error('Waypoint has no unambiguous mapped node within 15 m');
    return near[0]!.id;
  };
  const start = snap(request.startFinish),
    segments: Edge[] = [];
  let current = start;
  request.legs.forEach((leg, index) => {
    const next = request.legs[index + 1];
    let target: number;
    if (leg.via) target = snap(leg.via);
    else if (!next) target = start;
    else {
      if (!leg.road || !next.road) throw Error('Supply a waypoint at the road transition');
      const junctions = [...graph]
        .filter(
          ([, edges]) =>
            edges.some((e) => e.road === leg.road) && edges.some((e) => e.road === next.road),
        )
        .map(([id]) => id);
      if (junctions.length !== 1) throw Error('Ambiguous road intersection; supply a waypoint');
      target = junctions[0]!;
    }
    if (target === current) throw Error('Empty leg or out-and-back tail');
    const paths: Edge[][] = [];
    // Stop after two solutions. A cyclic/large search is refused, never guessed by shortest path.
    const stack = [{ node: current, path: [] as Edge[], seen: new Set([current]) }];
    let budget = 100000;
    while (stack.length && paths.length < 2) {
      if (--budget === 0) throw Error('Route search too broad; add road constraints or waypoints');
      const item = stack.pop()!;
      if (item.node === target) {
        paths.push(item.path);
        continue;
      }
      for (const e of graph.get(item.node) ?? []) {
        if ((leg.road && e.road !== leg.road) || item.seen.has(e.to)) continue;
        stack.push({ node: e.to, path: [...item.path, e], seen: new Set([...item.seen, e.to]) });
      }
    }
    if (paths.length !== 1)
      throw Error(
        paths.length
          ? 'ambiguous route; add road constraints or waypoints'
          : 'Disconnected route on allowed roads',
      );
    segments.push(...paths[0]!);
    current = target;
  });
  if (current !== start) throw Error('Route is not a closed loop');
  const visited = new Set<number>();
  for (const edge of segments) {
    if (visited.has(edge.from))
      throw Error('Repeated node: out-and-back tail or self-intersection');
    visited.add(edge.from);
  }
  const points = [nodes.get(start)!, ...segments.map((e) => nodes.get(e.to)!)];
  const lengthM = makeRoute(points).length;
  if (Math.abs(lengthM - request.citedLengthM) > request.citedLengthM * request.toleranceFraction)
    throw Error(
      `Lap length ${lengthM.toFixed(1)} m disagrees with cited ${request.citedLengthM} m`,
    );
  let area = 0;
  for (let i = 1; i < points.length; i++)
    area += points[i - 1]!.lon * points[i]!.lat - points[i]!.lon * points[i - 1]!.lat;
  if (area === 0 || (area < 0 ? 'clockwise' : 'counterclockwise') !== request.direction)
    throw Error('Mapped loop direction disagrees with request');
  return {
    request,
    points,
    lengthM,
    segments,
    junctions: segments.map((e) => ({ nodeId: e.from, selected: e, choices: graph.get(e.from)! })),
    status: 'candidate-requires-review',
  };
}
