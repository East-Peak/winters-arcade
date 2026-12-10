import type { SectorConfig, Track } from './types';

export interface WidthKnot {
  readonly atM: number;
  readonly widthM: number;
  /** Positive shifts the usable corridor to the right of the route centerline. */
  readonly offsetM?: number;
}

/** Validated immutable real-route data, independent of rendering and simulation policy. */
export interface RoadWidthProfile {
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
export function roadWidthAt(track: Track, s: number): RoadEdges {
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
