import { findSector } from './sectors';
import type { SectorConfig, Track, TrackSample } from './types';

/**
 * Where race distance `s` falls: which lap, and how far along it. The seam between two laps
 * wraps to the start of the next; the end of the last lap does not, and nothing wraps before
 * the start. Riders roll on past the line, so everything beyond the last lap's end sits at
 * that end (on the last lap).
 */
function locate(track: Track, s: number): { lap: number; at: number } {
  const { laps } = track.course;
  if (!(s > 0)) return { lap: 0, at: 0 };
  if (s >= laps * track.length) return { lap: laps - 1, at: track.length };
  const lap = Math.floor(s / track.length);
  return { lap, at: Math.max(0, s - lap * track.length) };
}

/** Position along the lap that race distance `s` is at (see `locate` for the ends). */
export function lapPosition(track: Track, s: number): number {
  return locate(track, s).at;
}

/**
 * Sample at race distance `s`, linearly interpolated. `sample.s` is the position along the
 * lap. Heading keeps counting up across laps, so it stays continuous over the seam (a closed
 * lap ends a whole turn on from where it began).
 */
export function sampleAt(track: Track, s: number): TrackSample {
  if (Number.isNaN(s)) throw new RangeError('sampleAt: s must be a number, got NaN');
  const { lap, at: c } = locate(track, s);
  const last = track.samples.length - 1;
  const first = track.samples[0] as TrackSample;
  const turned = lap * ((track.samples[last] as TrackSample).heading - first.heading);
  const f = c / track.step;
  const i = Math.min(Math.floor(f), last);
  const a = track.samples[i] as TrackSample;
  if (i === last || f === i) return lap === 0 ? a : { ...a, heading: a.heading + turned };
  const b = track.samples[i + 1] as TrackSample;
  const t = f - i;
  const lerp = (p: number, q: number) => p + (q - p) * t;
  return {
    s: c,
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    // Headings are stored unwrapped, so plain interpolation has no seam.
    heading: lerp(a.heading, b.heading) + turned,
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

/** Sector at race distance `s`; boundaries belong to the later sector, the end to the last. */
export function sectorAt(track: Track, s: number): SectorConfig {
  return findSector(track.course.sectors, lapPosition(track, s));
}
