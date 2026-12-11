import { readLocalMap } from '../courseSheet/localMap.ts';
import {
  bearingDeg,
  joinRings,
  makePlane,
  makeRoute,
  pointInRings,
  resampleRoute,
  type LatLon,
} from '../courseSheet/geo.ts';
import { corridorContains } from '../courseSheet/mapCorridor.ts';
interface Sample {
  s: number;
  ele: number;
}
interface GradeEvidence {
  source: { url: string; date: string };
  maxAbsGrade: number;
}
const totals = (s: readonly Sample[]) => ({
  minM: Math.min(...s.map((p) => p.ele)),
  maxM: Math.max(...s.map((p) => p.ele)),
  ascentM: s.slice(1).reduce((n, p, i) => n + Math.max(0, p.ele - s[i]!.ele), 0),
});
/** Conservative single-pass isolated-sample replacement, with two unchanged supporting samples on each side. */
export function smoothElevation(input: readonly Sample[], grade?: GradeEvidence) {
  if (
    input.length < 2 ||
    input.some(
      (p, i) =>
        !Number.isFinite(p.s) ||
        !Number.isFinite(p.ele) ||
        (i === 0 ? p.s !== 0 : p.s <= input[i - 1]!.s),
    )
  )
    throw Error('Invalid elevation samples');
  const samples = input.map((p) => ({ ...p })),
    changes: { s: number; before: number; after: number }[] = [];
  const before = totals(input),
    length = input.at(-1)!.s;
  const eligible = Boolean(
    grade?.source?.url &&
    /^https?:\/\//.test(grade.source.url) &&
    /^\d{4}-\d{2}-\d{2}$/.test(grade.source.date) &&
    Number.isFinite(Date.parse(grade.source.date)) &&
    Number.isFinite(grade.maxAbsGrade) &&
    grade.maxAbsGrade >= 0 &&
    grade.maxAbsGrade <= 0.01 &&
    length <= 5000 &&
    before.maxM - before.minM <= 10,
  );
  if (eligible)
    for (let i = 2; i < input.length - 2; i++) {
      const [a, b, p, c, d] = input.slice(i - 2, i + 3) as [Sample, Sample, Sample, Sample, Sample];
      const spans = [b.s - a.s, p.s - b.s, c.s - p.s, d.s - c.s];
      if (spans.some((s) => s < 10 || s > 30)) continue;
      const baseline = b.ele + ((c.ele - b.ele) * (p.s - b.s)) / (c.s - b.s),
        residual = p.ele - baseline;
      const support = Math.max(
        Math.abs((b.ele - a.ele) / (b.s - a.s)),
        Math.abs((d.ele - c.ele) / (d.s - c.s)),
        Math.abs((c.ele - b.ele) / (c.s - b.s)),
      );
      if (
        support > 0.01 ||
        Math.abs(residual) < 0.75 ||
        Math.abs(residual) > 2 ||
        (p.ele - b.ele) * (c.ele - p.ele) >= 0
      )
        continue;
      samples[i]!.ele = baseline;
      changes.push({ s: p.s, before: p.ele, after: baseline });
    }
  return {
    samples,
    changes,
    before,
    after: totals(samples),
    eligible,
    reason: eligible
      ? 'Isolated excursions only; endpoints and sustained grades preserved'
      : 'Not eligible: requires dated near-flat grade evidence, lap <=5 km and relief <=10 m',
  };
}
interface Piece {
  length: number;
  curvature: number;
}
interface Alignment {
  startM: number;
  endM: number;
  notes?: string;
  finding?: string;
}
interface LintInput {
  pieces: readonly Piece[];
  closed: boolean;
  points: readonly LatLon[];
  landXml?: string;
  alignmentFindings?: readonly Alignment[];
  /** The corner table and sector map of the compiled course, to check that game meter 0 is the route seam. */
  seam?: {
    corners: readonly { realM: number; gameM: number }[];
    sectors: readonly {
      realStartM: number;
      realEndM: number;
      gameStart: number;
      gameEnd: number;
    }[];
  };
}
/** Most a corner's game meter may differ from the sector mapping of its real meter. */
const SEAM_TOLERANCE_M = 5;
export function lintGeometry(input: LintInput) {
  const findings: { kind: string; startM: number; endM: number; detail: string }[] = [],
    missing: string[] = [];
  let at = 0;
  // A turn may be split at mapping knots or at the lap seam. Keep continuous
  // same-direction fragments together before applying the angular threshold.
  const groups: { startM: number; endM: number; angle: number }[] = [];
  for (const p of input.pieces) {
    if (!Number.isFinite(p.length) || p.length <= 0 || !Number.isFinite(p.curvature))
      throw Error('Invalid geometry piece');
    const startM = at;
    at += p.length;
    const angle = (p.length * p.curvature * 180) / Math.PI;
    const previous = groups.at(-1);
    if (previous && previous.endM === startM && previous.angle * angle > 0) {
      previous.endM = at;
      previous.angle += angle;
    } else if (angle !== 0) groups.push({ startM, endM: at, angle });
  }
  const first = groups[0];
  const last = groups.at(-1);
  if (
    input.closed &&
    groups.length > 1 &&
    first &&
    last &&
    first.startM === 0 &&
    last.endM === at &&
    first.angle * last.angle > 0
  ) {
    // Keep the wrapped turn first, with a negative start, so gaps still use
    // the ordinary ordered lap coordinates. Findings below wrap it for display.
    first.startM = last.startM - at;
    first.angle += last.angle;
    groups.pop();
  }
  const turns = groups.filter((p) => Math.abs(p.angle) >= 50);
  for (let i = 0; i < turns.length; i++) {
    const a = turns[i]!,
      b = turns[(i + 1) % turns.length]!;
    if (i === turns.length - 1 && !input.closed) continue;
    const gap = b.startM + (i === turns.length - 1 ? at : 0) - a.endM;
    if (a.angle * b.angle < 0 && gap <= 30)
      findings.push({
        kind: 'opposing-turns',
        startM: (a.startM + at) % at,
        endM: b.endM,
        detail: `${a.angle.toFixed(1)} / ${b.angle.toFixed(1)} degrees, ${gap.toFixed(1)} m between turns`,
      });
  }
  for (const corner of input.seam?.corners ?? []) {
    const sector = input.seam!.sectors.find(
      (s) => corner.realM >= s.realStartM && corner.realM <= s.realEndM,
    );
    if (!sector) continue;
    const mapped =
      sector.gameStart +
      ((corner.realM - sector.realStartM) / (sector.realEndM - sector.realStartM)) *
        (sector.gameEnd - sector.gameStart);
    const offset = corner.gameM - mapped;
    if (Math.abs(offset) > SEAM_TOLERANCE_M)
      findings.push({
        kind: 'seam-offset',
        startM: corner.gameM,
        endM: corner.gameM,
        detail: `start line offset from route seam: the corner at real ${corner.realM.toFixed(1)} m sits at game ${corner.gameM.toFixed(1)} m, ${Math.abs(offset).toFixed(1)} m ${offset > 0 ? 'after' : 'before'} its sector mapping (${mapped.toFixed(1)} m)`,
      });
  }
  if (input.alignmentFindings === undefined) missing.push('alignment review');
  else
    for (const f of input.alignmentFindings)
      findings.push({
        kind: 'alignment-hold',
        startM: f.startM,
        endM: f.endM,
        detail:
          f.notes ?? f.finding ?? 'Unresolved alignment hold; historical 7 m cap is not clearance',
      });
  if (!input.landXml) missing.push('local land-use extract');
  else if (input.points.length < 2) missing.push('route polyline');
  else {
    const origin = input.points[0]!,
      plane = makePlane(origin.lat, origin.lon);
    const polygons = readLocalMap(input.landXml, (e) =>
      Boolean(e.tags['landuse'] || e.tags['building'] || e.tags['natural'] === 'water'),
    );
    if (!polygons.length) missing.push('land-use polygons absent from extract');
    for (const polygon of polygons) {
      const tags = polygon.tags;
      if (
        !tags['building'] &&
        tags['natural'] !== 'water' &&
        ![
          'grass',
          'forest',
          'farmland',
          'farmyard',
          'orchard',
          'vineyard',
          'meadow',
          'cemetery',
          'allotments',
          'recreation_ground',
          'construction',
        ].includes(tags['landuse'] ?? '')
      )
        continue;
      const shapes = polygon.selectionShapes;
      const rings = joinRings(shapes.map((r) => r.map((p) => plane.xy(p.lat, p.lon))));
      if (!rings.length) {
        missing.push(`unclosed land-use polygon ${polygon.id}`);
        continue;
      }
      // Continuous segment intersections, not point sampling. A nominal 7 m corridor is only a lint envelope.
      if (
        input.points.some((p) => pointInRings(plane.xy(p.lat, p.lon), rings)) ||
        corridorContains(
          input.points.map((p) => [p.lat, p.lon]),
          3.5,
          shapes.map((r) => r.map((p) => [p.lat, p.lon])),
        )
      )
        findings.push({
          kind: 'non-road-corridor',
          startM: 0,
          endM: at,
          detail: `OSM ${polygon.type} ${polygon.id}: ${tags['landuse'] ?? tags['building'] ?? 'water'} intersects nominal 7 m corridor; review crossing/bridge evidence`,
        });
    }
  }
  return { promotable: findings.length === 0 && missing.length === 0, findings, missing };
}

/** Turn pieces read off a polyline, for courses whose compiled form carries none (road courses). 5 m samples; a corner spread over 15 m counts as one turn. */
export function piecesFromLine(points: readonly LatLon[]): Piece[] {
  const samples = resampleRoute(makeRoute(points), 5);
  const heading = samples.slice(1).map((p, i) => bearingDeg(samples[i]!, p));
  const turns = heading.slice(1).map((h, i) => ((((h - heading[i]!) % 360) + 540) % 360) - 180);
  const pieces: Piece[] = [{ length: 5, curvature: 0 }];
  let group: { length: number; angle: number } | undefined;
  const flush = () => {
    if (group)
      pieces.push({
        length: group.length,
        curvature: (group.angle * Math.PI) / 180 / group.length,
      });
    group = undefined;
  };
  for (const turn of turns) {
    if (Math.abs(turn) < 1) {
      flush();
      pieces.push({ length: 5, curvature: 0 });
    } else if (group && Math.sign(group.angle) === Math.sign(turn) && group.length < 15) {
      group.length += 5;
      group.angle += turn;
    } else {
      flush();
      group = { length: 5, angle: turn };
    }
  }
  flush();
  return pieces;
}
