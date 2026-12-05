import { wrapAngle } from './geometry';
import type { Track } from './types';

/** How far the end of a lap may be from its start, metres, and how far off its heading, radians. */
export const SEAM_TOLERANCE = { position: 0.5, heading: 0.02 } as const;

/**
 * A course of several laps rides the same road each lap, and so does a circuit of one: the end of
 * the lap has to meet its start, in place and in heading (a whole turn on, as headings count on).
 * Throws if not.
 */
export function assertClosedLoop(track: Track): void {
  if (track.course.laps === 1 && !track.course.loop) return;
  const first = track.samples[0];
  const last = track.samples[track.samples.length - 1];
  if (!first || !last) throw new RangeError('track: no samples');
  const gap = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z);
  const turn = Math.abs(wrapAngle(last.heading - first.heading));
  if (!(gap <= SEAM_TOLERANCE.position) || !(turn <= SEAM_TOLERANCE.heading)) {
    throw new RangeError(
      `track: ${track.course.loop ? 'a circuit' : `a course of ${track.course.laps} laps`} needs a closed loop, but the lap ends ` +
        `${gap.toFixed(1)} m and ${turn.toFixed(2)} rad from where it begins ` +
        `(tolerance ${SEAM_TOLERANCE.position} m, ${SEAM_TOLERANCE.heading} rad)`,
    );
  }
}
