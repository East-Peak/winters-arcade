import type { Track } from '../track/types';
import type { RoadWidthProfile } from '../track/roadWidth';

/** Same route/frame identity as dressing; no dependency on render modules. */
export interface WidthRoute {
  id: string;
  sha256: string;
  frameSha256: string;
  direction: 'forward' | 'reverse';
  startAnchor: string;
  lengthM: number;
}
export interface WidthSource {
  schema: 1;
  route: WidthRoute;
  knots: {
    atM: number;
    widthM: number;
    offsetM?: number;
    basis: 'estimate' | 'default' | 'measured';
    confidence: 'high' | 'medium' | 'low';
    source: string;
  }[];
}

const fail = (why: string): never => {
  throw new Error(`road width: ${why}`);
};
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function fields(value: unknown, allowed: readonly string[]): void {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  )
    fail('unknown field/object');
}

/** Explicit opt-in boundary. The normal course registry is unchanged until sim/render integration. */
export function withRoadWidth(
  track: Track,
  source: WidthSource | undefined,
  route: WidthRoute,
): Track {
  if (source === undefined) return track;
  if ((track.course as { kind?: string }).kind !== 'criterium' || !track.course.loop)
    fail('requires a loop criterium');
  fields(source, ['schema', 'route', 'knots']);
  if (source.schema !== 1) fail('schema');
  fields(source.route, ['id', 'sha256', 'frameSha256', 'direction', 'startAnchor', 'lengthM']);
  const identity = source.route;
  if (
    !identity ||
    typeof identity.id !== 'string' ||
    !identity.id ||
    typeof identity.startAnchor !== 'string' ||
    !identity.startAnchor ||
    !/^[a-f0-9]{64}$/.test(identity.sha256) ||
    !/^[a-f0-9]{64}$/.test(identity.frameSha256) ||
    !['forward', 'reverse'].includes(identity.direction) ||
    !finite(identity.lengthM) ||
    identity.lengthM <= 0
  )
    fail('route identity');
  for (const key of ['id', 'sha256', 'frameSha256', 'direction', 'startAnchor', 'lengthM'] as const)
    if (identity[key] !== route[key]) fail(`route ${key} changed; remap width observations`);
  const sectors = track.course.sectors;
  if (
    !sectors.length ||
    !finite(track.length) ||
    track.length <= 0 ||
    sectors[0]!.realStartM !== 0 ||
    sectors[0]!.gameStart !== 0 ||
    sectors.at(-1)!.realEndM !== route.lengthM ||
    sectors.at(-1)!.gameEnd !== track.length
  )
    fail('mapping extent');
  sectors.forEach((s, i) => {
    if (
      ![s.realStartM, s.realEndM, s.gameStart, s.gameEnd].every(finite) ||
      s.realEndM <= s.realStartM ||
      s.gameEnd <= s.gameStart ||
      (i > 0 &&
        (sectors[i - 1]!.realEndM !== s.realStartM || sectors[i - 1]!.gameEnd !== s.gameStart))
    )
      fail('mapping continuity');
  });
  if (!Array.isArray(source.knots) || source.knots.length < 2)
    fail('knots need both lap endpoints');
  source.knots.forEach((k, i) => {
    fields(k, ['atM', 'widthM', 'offsetM', 'basis', 'confidence', 'source']);
    if (
      !finite(k.atM) ||
      k.atM < 0 ||
      k.atM > route.lengthM ||
      (i > 0 && k.atM <= source.knots[i - 1]!.atM) ||
      !finite(k.widthM) ||
      k.widthM < 2 ||
      (k.offsetM !== undefined && !finite(k.offsetM)) ||
      !['estimate', 'default', 'measured'].includes(k.basis) ||
      !['high', 'medium', 'low'].includes(k.confidence) ||
      typeof k.source !== 'string' ||
      !/^[a-z0-9][a-z0-9/-]*$/.test(k.source)
    )
      fail('invalid knot or evidence');
  });
  // Smoothstep's maximum derivative is 1.5. Bound both edges after route compression;
  // a smooth mathematical curve can otherwise be an effectively instantaneous pinch.
  for (let i = 1; i < source.knots.length; i++) {
    const a = source.knots[i - 1]!,
      b = source.knots[i]!;
    const shift = Math.abs((b.offsetM ?? 0) - (a.offsetM ?? 0));
    const edgeTravel = shift + Math.abs(b.widthM - a.widthM) / 2;
    for (const sector of sectors) {
      if (sector.realStartM >= b.atM || sector.realEndM <= a.atM) continue;
      const compression =
        (sector.realEndM - sector.realStartM) / (sector.gameEnd - sector.gameStart);
      if ((1.5 * edgeTravel * compression) / (b.atM - a.atM) > 0.2)
        fail('taper edge slope exceeds 0.2 m per game meter');
    }
  }
  const first = source.knots[0]!,
    last = source.knots.at(-1)!;
  if (
    first.atM !== 0 ||
    last.atM !== route.lengthM ||
    first.widthM !== last.widthM ||
    (first.offsetM ?? 0) !== (last.offsetM ?? 0)
  )
    fail('loop seam');
  const profile: RoadWidthProfile = Object.freeze({
    lengthM: route.lengthM,
    knots: Object.freeze(source.knots.map((k) => Object.freeze({ ...k }))),
    mapping: Object.freeze(
      sectors.map(({ gameStart, gameEnd, realStartM, realEndM }) =>
        Object.freeze({ gameStart, gameEnd, realStartM, realEndM }),
      ),
    ),
  });
  return { ...track, widthProfile: profile };
}
