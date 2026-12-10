import type { SectorConfig, Track } from './types';

export interface WidthKnot {
  readonly atM: number;
  readonly widthM: number;
  /** Positive shifts the usable corridor to the right of the route centerline. */
  readonly offsetM?: number;
}

/** Validated immutable real-route data, independent of rendering and simulation policy. */
export interface WidthException {
  readonly from: number;
  readonly to: number;
  readonly at: number;
  readonly side: -1 | 1;
  readonly requestedWidth: number;
  readonly grantedWidth: number;
  readonly reduction: number;
  readonly taper: number;
  readonly routeLook: boolean;
  readonly reason: string;
}

export interface RoadWidthProfile {
  readonly exceptions?: readonly WidthException[];
  readonly lengthM: number;
  readonly knots: readonly WidthKnot[];
  readonly mapping: readonly Pick<
    SectorConfig,
    'gameStart' | 'gameEnd' | 'realStartM' | 'realEndM'
  >[];
}

export interface RoadEdges {
  readonly width: number;
  readonly offset: number;
  readonly left: number;
  readonly right: number;
}

/** Physical tarmac edges at race distance s. An absent profile retains the legacy scalar. */
export function requestedRoadWidthAt(track: Track, s: number): RoadEdges {
  const profile = track.widthProfile;
  if (!profile) {
    return {
      width: track.roadWidth,
      offset: 0,
      left: -track.roadWidth / 2,
      right: track.roadWidth / 2,
    };
  }
  const lap = ((s % track.length) + track.length) % track.length;
  const sector = profile.mapping.find((r) => lap < r.gameEnd)!;
  const real =
    sector.realStartM +
    ((lap - sector.gameStart) / (sector.gameEnd - sector.gameStart)) *
      (sector.realEndM - sector.realStartM);
  // Binary search the real-route interval; retain the original smoothstep across sector joins.
  let lo = 0,
    hi = profile.knots.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (profile.knots[mid]!.atM <= real) lo = mid;
    else hi = mid;
  }
  const a = profile.knots[lo]!,
    b = profile.knots[hi]!;
  const u = (real - a.atM) / (b.atM - a.atM);
  const t = u * u * (3 - 2 * u);
  const width = a.widthM + (b.widthM - a.widthM) * t;
  const offset = (a.offsetM ?? 0) + ((b.offsetM ?? 0) - (a.offsetM ?? 0)) * t;
  return { width, offset, left: offset - width / 2, right: offset + width / 2 };
}

/** One granted corridor for physics, mesh, occupancy and paint. */
export function roadWidthAt(track: Track, s: number): RoadEdges {
  const requested = requestedRoadWidthAt(track, s);
  const exceptions = track.widthProfile?.exceptions;
  if (!exceptions?.length) return requested;
  const lap = ((s % track.length) + track.length) % track.length;
  let left = 0,
    right = 0;
  let fallback = false;
  for (const e of exceptions) {
    let distance = Infinity;
    for (const shift of [-track.length, 0, track.length]) {
      const p = lap + shift;
      distance = Math.min(distance, Math.max(e.from - p, p - e.to, 0));
    }
    const u = Math.min(1, distance / e.taper);
    const reduction = e.reduction * (1 - u * u * (3 - 2 * u));
    if (reduction > 0 && e.routeLook) fallback = true;
    if (e.side < 0) left = Math.max(left, reduction);
    else right = Math.max(right, reduction);
  }
  if (fallback && requested.width - left - right < 7) {
    const scale = Math.max(0, requested.width - 7) / (left + right);
    left *= scale;
    right *= scale;
  }
  const l = requested.left + left,
    r = requested.right - right;
  return { left: l, right: r, width: r - l, offset: (l + r) / 2 };
}
