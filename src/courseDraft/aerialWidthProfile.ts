import type { Track } from '../track/types';
import { readAerialWidthEvidence, type AerialWidthEvidence } from './aerialWidthEvidence';
import { withRoadWidth, type WidthRoute, type WidthSource } from './roadWidth';
import { grantRoadWidth } from '../track/widthExceptions';
import { roadWidthAt } from '../track/roadWidth';

/** Additional stretches named in the report's finding notes, not separate JSON rows.
 * Keep these explicit: parsing prose is not a source-data contract. No route is moved.
 */
export function aerialAlignmentHolds(data: AerialWidthEvidence) {
  const extra: Record<string, number[][]> = {
    'golden-state-circuit-race': [
      [1875, 2375],
      [2625, 2825],
    ],
    'golden-state-criterium': [[1175, 1325]],
  };
  return [
    ...(data.alignmentFindings ?? []),
    ...(extra[data.route.id] ?? []).map(([startM, endM]) => ({
      startM: startM!,
      endM: endM!,
      notes: 'Additional curb bias in aerial-width-2026-12-10 report',
    })),
  ];
}

type Cell = {
  startM: number;
  endM: number;
  widthM: number | null;
  offsetM: number;
  source: string;
  confidence: number;
};
/** Approved aerial adoption. Unknowns bridge known neighbors; original evidence is never edited.
 * Transitions occupy wider pavement, retaining the whole narrow interval. If a short flare
 * cannot fit bounded shoulders, lower its peak rather than erase its neighboring pinch.
 */
export function aerialWidthSource(
  track: Track,
  input: AerialWidthEvidence,
  route: WidthRoute,
  edgeSlope = 0.2,
): WidthSource {
  const data = readAerialWidthEvidence(input, route);
  const findings = aerialAlignmentHolds(data);
  const length = track.course.sectors.at(-1)!.realEndM;
  const cuts = [
    ...new Set([
      0,
      length,
      ...data.resolved.flatMap((r) => [r.startM, r.endM]),
      ...findings.flatMap((r) => [r.startM, r.endM]),
    ]),
  ]
    .filter((s) => s <= length)
    .sort((a, b) => a - b);
  const cells: Cell[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const startM = cuts[i]!,
      endM = cuts[i + 1]!;
    const r = data.resolved.find((r) => r.startM <= startM && r.endM >= endM);
    const hold =
      r?.source !== 'owner' && findings.some((h) => h.startM <= startM && h.endM >= endM);
    const cell: Cell = {
      startM,
      endM,
      widthM: hold
        ? 7
        : r?.withhold || r?.method === 'unknown' || r?.source === 'reference-lap'
          ? null
          : (r?.widthM ?? null),
      offsetM: hold ? 0 : (r?.offsetM ?? 0),
      confidence: hold ? 0 : (r?.confidence ?? 0),
      source: hold
        ? 'aerial-alignment-hold'
        : `aerial-adopted-${r?.source ?? 'unknown'}-${r?.method ?? 'estimate'}`,
    };
    const previous = cells.at(-1);
    if (
      previous &&
      previous.widthM === cell.widthM &&
      previous.offsetM === cell.offsetM &&
      previous.source === cell.source
    )
      previous.endM = endM;
    else cells.push(cell);
  }
  const holds = cells.filter((c) => c.source === 'aerial-alignment-hold');
  const known = cells.filter((c): c is Cell & { widthM: number } => c.widthM !== null);
  if (!known.length) throw new Error('aerial width: no known neighbors to bridge');
  const compression = Math.max(
    ...track.course.sectors.map((s) => (s.realEndM - s.realStartM) / (s.gameEnd - s.gameStart)),
  );
  // Smoothstep peak derivative is 1.5; each centered edge travels half the width change.
  const rate = (2 * edgeSlope - 0.000001) / 1.5 / compression;
  const knots: WidthSource['knots'] = [];
  const add = (atM: number, widthM: number, c: Cell, bridge = false) =>
    knots.push({
      atM,
      widthM,
      offsetM: c.offsetM,
      basis: !bridge && c.source.includes('measured') ? 'measured' : 'estimate',
      confidence: !bridge && c.confidence >= 0.6 ? 'medium' : 'low',
      source: bridge ? `aerial-read-bridge${c.source.includes('owner') ? '-owner' : ''}` : c.source,
    });
  for (let i = 0; i < known.length; i++) {
    const c = known[i]!,
      prev = known[(i + known.length - 1) % known.length]!,
      next = known[(i + 1) % known.length]!;
    const gapBefore = (c.startM - prev.endM + length) % length;
    const gapAfter = (next.startM - c.endM + length) % length;
    const held = c.source === 'aerial-alignment-hold';
    const beforeDelta =
      prev.source === 'aerial-alignment-hold'
        ? Math.abs(c.widthM - prev.widthM)
        : Math.max(0, c.widthM - prev.widthM);
    const afterDelta =
      next.source === 'aerial-alignment-hold'
        ? Math.abs(c.widthM - next.widthM)
        : Math.max(0, c.widthM - next.widthM);
    const start = c.startM + (!held ? Math.max(0, beforeDelta / rate - gapBefore) : 0);
    const end = c.endM - (!held ? Math.max(0, afterDelta / rate - gapAfter) : 0);
    if (start <= end) {
      add(start, c.widthM, c, gapBefore > 0);
      if (end > start) add(end, c.widthM, c, gapAfter > 0);
    } else add((c.startM + c.endM) / 2, c.widthM, c);
  }
  // Interpolate the circular unknown/taper span, rather than forcing its narrower end
  // onto the start line and stretching that taper over the whole opening street.
  const first = knots[0]!,
    last = knots.at(-1)!;
  const u =
    first.atM === 0
      ? 1
      : last.atM === length
        ? 0
        : (length - last.atM) / (first.atM + length - last.atM);
  const blend = u * u * (3 - 2 * u);
  const seam = last.widthM + (first.widthM - last.widthM) * blend;
  const offsetM = (last.offsetM ?? 0) + ((first.offsetM ?? 0) - (last.offsetM ?? 0)) * blend;
  const endpoint = {
    ...first,
    widthM: seam,
    offsetM,
    source: 'aerial-read-bridge',
    basis: 'estimate' as const,
    confidence: 'low' as const,
  };
  if (first.atM !== 0) knots.unshift({ ...endpoint, atM: 0 });
  if (last.atM !== length) knots.push({ ...endpoint, atM: length });
  // Coalesce equal-boundary observations; narrow evidence takes priority over a flare.
  const unique = knots.filter((k, i) => {
    const next = knots[i + 1];
    if (next?.atM !== k.atM) return true;
    next.widthM = Math.min(next.widthM, k.widthM);
    return false;
  });
  const observations = unique.map((k) => k.widthM);
  // A mandated seven-meter hold also owns its approach: do not lower it to fit an
  // adjacent narrow reading. Raise only the conflicting shoulder, keeping the evidence raw.
  for (const k of unique)
    for (const h of holds) {
      const distance = Math.min(
        ...[-length, 0, length].map((shift) =>
          Math.max(h.startM - (k.atM + shift), k.atM + shift - h.endM, 0),
        ),
      );
      k.widthM = Math.max(k.widthM, 7 - rate * distance);
    }
  for (let pass = 0; pass < 3; pass++) {
    unique[0]!.widthM = unique.at(-1)!.widthM = Math.min(unique[0]!.widthM, unique.at(-1)!.widthM);
    for (let i = 1; i < unique.length; i++)
      unique[i]!.widthM = Math.min(
        unique[i]!.widthM,
        unique[i - 1]!.widthM + rate * (unique[i]!.atM - unique[i - 1]!.atM),
      );
    for (let i = unique.length - 2; i >= 0; i--)
      unique[i]!.widthM = Math.min(
        unique[i]!.widthM,
        unique[i + 1]!.widthM + rate * (unique[i + 1]!.atM - unique[i]!.atM),
      );
  }
  unique[0]!.widthM = unique.at(-1)!.widthM = Math.min(unique[0]!.widthM, unique.at(-1)!.widthM);
  unique.forEach((k, i) => {
    if (Math.abs(k.widthM - observations[i]!) < 1e-9) return;
    if (k.source.includes('owner'))
      throw new Error('aerial width: owner correction conflicts with bounded hold/taper');
    k.source += '-taper-limited';
    k.basis = 'estimate';
    k.confidence = 'low';
  });
  return { schema: 1, route: { ...route, lengthM: length }, knots: unique };
}

/** Keep the maximum-detail profile unless existing corner tapers would exceed the shared
 * edge-slope bound or encroach on a mandated hold. In that case reserve half the slope
 * allowance for those exceptions. Both candidates preserve the actual narrow plateaus.
 */
export function safeAerialWidthSource(
  track: Track,
  data: AerialWidthEvidence,
  route: WidthRoute,
): WidthSource {
  for (const slope of [0.2, 0.1]) {
    const source = aerialWidthSource(track, data, route, slope);
    const granted = grantRoadWidth(withRoadWidth(track, source, source.route));
    let safe = true;
    for (let s = 0; s < track.length; s += 0.25) {
      const end = Math.min(s + 0.25, track.length);
      const a = roadWidthAt(granted, s),
        b = roadWidthAt(granted, end);
      if (Math.max(Math.abs(b.left - a.left), Math.abs(b.right - a.right)) / (end - s) > 0.200001) {
        safe = false;
        break;
      }
    }
    for (const h of aerialAlignmentHolds(data)) {
      const stations = [h.startM, h.endM];
      for (let real = h.startM; real < h.endM; real += 0.25) stations.push(real);
      for (const real of stations) {
        if (
          real > source.route.lengthM ||
          data.resolved.some((r) => r.source === 'owner' && real >= r.startM && real <= r.endM)
        )
          continue;
        const m = track.course.sectors.find((m) => real <= m.realEndM)!;
        const at =
          m.gameStart +
          ((real - m.realStartM) * (m.gameEnd - m.gameStart)) / (m.realEndM - m.realStartM);
        if (Math.abs(roadWidthAt(granted, at).width - 7) > 1e-8) {
          safe = false;
          break;
        }
      }
    }
    if (safe) return source;
  }
  throw new Error(`aerial width: granted slopes/holds need review for ${route.id}`);
}
