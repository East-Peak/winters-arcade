import { roadWidthAt } from '../track/roadWidth';
import type { Track } from '../track/types';

/** Unsigned distance to this side's granted edge. */
export function edgeAt(track: Track, s: number, side: number): number {
  const w = roadWidthAt(track, s);
  return side < 0 ? -w.left : w.right;
}

/** Preserve the existing curb setback, including for asymmetric local exceptions. */
export function setbackAt(track: Track, s: number, lateral: number): number {
  if (!track.widthProfile || lateral === 0) return lateral;
  const side = Math.sign(lateral);
  return lateral + side * (edgeAt(track, s, side) - track.roadWidth / 2);
}

/** Paint coordinates within the legacy ribbon map to the granted ribbon. */
export function paintAt(track: Track, s: number, lateral: number): number {
  if (!track.widthProfile) return lateral;
  const w = roadWidthAt(track, s);
  return w.offset + (lateral * w.width) / track.roadWidth;
}

/** Small inward edge chevrons start before a visible narrowing; no new prop family. */
export function narrowingCues(track: Track): { s: number; d: number; side: number }[] {
  if (!track.widthProfile) return [];
  const cues: { s: number; d: number; side: number }[] = [];
  for (let s = 0; s < track.length; s += 6) {
    const now = roadWidthAt(track, s),
      next = roadWidthAt(track, s + 18);
    for (const side of [-1, 1]) {
      const inward = side < 0 ? next.left - now.left : now.right - next.right;
      if (inward > 0.25) cues.push({ s, side, d: side < 0 ? now.left + 0.5 : now.right - 0.5 });
    }
  }
  return cues;
}

const maxima = new WeakMap<Track, number>();
export function maximumEdge(track: Track): number {
  let max = maxima.get(track);
  if (max === undefined) {
    // Requested knots bound granted edges, which only move inward.
    max = track.widthProfile
      ? Math.max(...track.widthProfile.knots.map((k) => k.widthM / 2 + Math.abs(k.offsetM ?? 0)))
      : track.roadWidth / 2;
    maxima.set(track, max);
  }
  return max;
}

export function roadDrop(track: Track, s: number, lateral: number): number {
  return Math.max(0, Math.abs(lateral) - edgeAt(track, s, Math.sign(lateral))) * 0.18;
}

/** Signed physical lateral coordinate against a shoulder specified in legacy curb coordinates. */
export function shoulderFraction(track: Track, s: number, lateral: number, outer: number): number {
  const edge = edgeAt(track, s, Math.sign(lateral));
  const shiftedOuter = outer + edge - track.roadWidth / 2;
  return Math.max(0, Math.min(1, (Math.abs(lateral) - edge) / (shiftedOuter - edge)));
}

/** Shared triangulation cuts: legacy steps, plus exact profile/taper boundaries. */
export function roadStations(track: Track): number[] {
  const stations: number[] = [];
  for (let s = 0; s < track.length; s += track.step) stations.push(s);
  stations.push(track.length);
  const profile = track.widthProfile;
  if (!profile) return stations;
  for (const k of profile.knots) {
    const m = profile.mapping.find((m) => k.atM <= m.realEndM)!;
    stations.push(
      m.gameStart +
        ((k.atM - m.realStartM) / (m.realEndM - m.realStartM)) * (m.gameEnd - m.gameStart),
    );
  }
  for (const e of profile.exceptions ?? [])
    for (const s of [e.from - e.taper, e.from, e.to, e.to + e.taper])
      stations.push(((s % track.length) + track.length) % track.length);
  return stations.sort((a, b) => a - b).filter((s, i, all) => i === 0 || s - all[i - 1]! > 1e-8);
}
