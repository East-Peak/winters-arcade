import type { SectorConfig, Track, TrackSample } from './types';

/** Sample at game distance `s` (clamped to the track), linearly interpolated. */
export function sampleAt(track: Track, s: number): TrackSample {
  const last = track.samples.length - 1;
  const c = Math.min(Math.max(s, 0), track.length);
  const f = c / track.step;
  const i = Math.min(Math.floor(f), last);
  const a = track.samples[i] as TrackSample;
  if (i === last || f === i) return a;
  const b = track.samples[i + 1] as TrackSample;
  const t = f - i;
  const lerp = (p: number, q: number) => p + (q - p) * t;
  return {
    s: c,
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    // Headings are stored unwrapped, so plain interpolation has no seam.
    heading: lerp(a.heading, b.heading),
    curvature: lerp(a.curvature, b.curvature),
    grade: lerp(a.grade, b.grade),
  };
}

/** World position `lateral` metres right of the centerline at `s` (negative = left). */
export function toWorld(
  track: Track,
  s: number,
  lateral: number,
): { x: number; y: number; z: number; heading: number } {
  const c = sampleAt(track, s);
  return {
    x: c.x + Math.cos(c.heading) * lateral,
    y: c.y,
    z: c.z + Math.sin(c.heading) * lateral,
    heading: c.heading,
  };
}

/** Sector containing `s`; boundaries belong to the later sector, the end to the last. */
export function sectorAt(track: Track, s: number): SectorConfig {
  const sectors = track.sectors;
  for (let i = sectors.length - 1; i > 0; i--) {
    if (s >= (sectors[i] as SectorConfig).gameStart) return sectors[i] as SectorConfig;
  }
  return sectors[0] as SectorConfig;
}
