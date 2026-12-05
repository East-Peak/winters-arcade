import { findSector } from './sectors';
import type { SectorConfig, Track, TrackSample } from './types';

/**
 * Position along the lap that race distance `s` is at. The seam between two laps wraps to the
 * start of the next, and nothing wraps before the start. Riders roll on past the line: on a
 * circuit they ride on round the lap; on a road that ends somewhere else, everything beyond the
 * last lap's end sits at that end.
 */
export function lapPosition(track: Track, s: number): number {
  if (!(s > 0)) return 0;
  const { laps, loop } = track.course;
  if (!loop) {
    if (laps === 1) return s < track.length ? s : track.length;
    if (s >= laps * track.length) return track.length;
  }
  return Math.max(0, s - Math.floor(s / track.length) * track.length);
}

/** Which lap race distance `s` is on (off a circuit, the last lap holds everything past its end). */
function lapOf(track: Track, s: number): number {
  const { laps, loop } = track.course;
  if (!(s > 0)) return 0;
  const lap = Math.floor(s / track.length);
  return loop ? lap : Math.min(laps - 1, lap);
}

/** Is race distance `s` on the last lap of the race (or past it)? What stands on the final lap only asks. */
export function onFinalLap(track: Track, s: number): boolean {
  return s >= (track.course.laps - 1) * track.length;
}

/**
 * Sample at race distance `s`, linearly interpolated. `sample.s` is the position along the
 * lap. Heading keeps counting up across laps, so it stays continuous over the seam (a closed
 * lap ends a whole turn on from where it began).
 */
export function sampleAt(track: Track, s: number): TrackSample {
  if (Number.isNaN(s)) throw new RangeError('sampleAt: s must be a number, got NaN');
  const c = lapPosition(track, s);
  const lap = lapOf(track, s);
  const samples = track.samples;
  const last = samples.length - 1;
  const turned =
    lap === 0
      ? 0
      : lap * ((samples[last] as TrackSample).heading - (samples[0] as TrackSample).heading);
  const f = c / track.step;
  const i = Math.min(Math.floor(f), last);
  const a = samples[i] as TrackSample;
  if (i === last || f === i) return lap === 0 ? a : { ...a, heading: a.heading + turned };
  const b = samples[i + 1] as TrackSample;
  const t = f - i;
  return {
    s: c,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    // Headings are stored unwrapped, so plain interpolation has no seam.
    heading: a.heading + (b.heading - a.heading) * t + turned,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    grade: a.grade + (b.grade - a.grade) * t,
  };
}

/**
 * The compass bearing (radians) of the real road at race distance `s`: the nearest sample's, which
 * is within half a step (2.5 m) of the truth, and constant within it. Weather reads this, not
 * the game road's heading, because the game flattens corners and the real course does not.
 */
export function realHeadingAt(track: Track, s: number): number {
  const i = Math.round(lapPosition(track, s) / track.step);
  const last = track.realHeadings.length - 1;
  return track.realHeadings[i < 0 ? 0 : i > last ? last : i] as number;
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
