import type { Track, TrackSample } from '../track/types';

/** Metres of road drawn past the end of the lap, so the road visibly carries on beyond the finish. */
export const RUN_OUT = 300;

/**
 * The track as the scenery draws it. A road that ends somewhere else than it began gets `RUN_OUT`
 * metres straight on along the heading and grade it ended with (a copy for drawing only; the track
 * the race runs on is not touched). A circuit needs none: past the end of its lap is its start.
 */
export function withRunOut(track: Track): Track {
  if (track.course.loop) return track;
  const last = track.samples[track.samples.length - 1] as TrackSample;
  const [fx, fz] = [Math.sin(last.heading), -Math.cos(last.heading)];
  const extra: TrackSample[] = [];
  for (let d = track.step; d <= RUN_OUT + 1e-9; d += track.step) {
    extra.push({
      s: last.s + d,
      x: last.x + fx * d,
      y: last.y + last.grade * d,
      z: last.z + fz * d,
      heading: last.heading,
      curvature: 0,
      grade: last.grade,
    });
  }
  const lastHeading = track.realHeadings[track.realHeadings.length - 1] as number;
  return {
    ...track,
    length: track.length + RUN_OUT,
    samples: [...track.samples, ...extra],
    realHeadings: [...track.realHeadings, ...extra.map(() => lastHeading)],
  };
}
