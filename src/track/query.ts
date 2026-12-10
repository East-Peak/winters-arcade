import { findSector } from './sectors';
import { wrapAngle } from './geometry';
import type { SectorConfig, Track, TrackSample } from './types';

/**
 * Position along the lap that race distance `s` is at. The seam between two laps wraps to the
 * start of the next; the end of the last lap does not, and nothing wraps before the start.
 * Riders roll on past the line, so everything beyond the last lap's end sits at that end.
 * (That is where the road is felt: on a circuit `sampleAt` still draws them riding on round.)
 */
export function lapPosition(track: Track, s: number): number {
  if (!(s > 0)) return 0;
  const { laps } = track.course;
  if (laps === 1) return s < track.length ? s : track.length;
  if (s >= laps * track.length) return track.length;
  return Math.max(0, s - Math.floor(s / track.length) * track.length);
}

/** Which lap race distance `s` is on (the last lap holds everything past its end). */
function lapOf(track: Track, s: number): number {
  const { laps } = track.course;
  if (laps === 1 || !(s > 0)) return 0;
  return Math.min(laps - 1, Math.floor(s / track.length));
}

/** Is race distance `s` on the last lap of the race (or past it)? What stands on the final lap only asks. */
export function onFinalLap(track: Track, s: number): boolean {
  return s >= (track.course.laps - 1) * track.length;
}

/**
 * Sample at race distance `s`, linearly interpolated. `sample.s` is the position along the
 * lap. Heading keeps counting up across laps, so it stays continuous over the seam (a closed
 * lap ends a whole turn on from where it began).
 *
 * Past the end of the race a rider is rolling out, not racing. On a road that ends somewhere else
 * they sit at its end. On a circuit they are drawn riding on round the lap, while the road is
 * still felt as it was at the line (its curvature and grade there), as on any course.
 */
export function sampleAt(track: Track, s: number): TrackSample {
  if (Number.isNaN(s)) throw new RangeError('sampleAt: s must be a number, got NaN');
  const { laps, loop } = track.course;
  const samples = track.samples;
  const last = samples.length - 1;
  if (loop && s >= laps * track.length) {
    const end = samples[last] as TrackSample;
    const on = placeAt(
      track,
      s - Math.floor(s / track.length) * track.length,
      Math.floor(s / track.length),
    );
    return { ...on, curvature: end.curvature, grade: end.grade };
  }
  return placeAt(track, lapPosition(track, s), lapOf(track, s));
}

/** The sample at lap position `c` of lap `lap`. */
function placeAt(track: Track, c: number, lap: number): TrackSample {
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
  // Placement must also accept compiled arcs whose atan2 headings wrap at +/- pi.
  // Correct only the interpolated orientation, not the simulation's samples, curvature,
  // grade or distance. Otherwise the lateral normal rotates a full turn too, sweeping
  // inside riders backward even on a wide, perfectly continuous corner.
  const f = c.s / track.step;
  const i = Math.min(Math.floor(f), track.samples.length - 1);
  const a = track.samples[i]!;
  const b = track.samples[i + 1];
  const delta = b ? b.heading - a.heading : 0;
  const heading =
    Math.abs(delta) > Math.PI ? c.heading + (wrapAngle(delta) - delta) * (f - i) : c.heading;
  return {
    x: c.x + Math.cos(heading) * lateral,
    y: c.y,
    z: c.z + Math.sin(heading) * lateral,
    heading,
  };
}

/** Sector at race distance `s`; boundaries belong to the later sector, the end to the last. */
export function sectorAt(track: Track, s: number): SectorConfig {
  return findSector(track.course.sectors, lapPosition(track, s));
}
