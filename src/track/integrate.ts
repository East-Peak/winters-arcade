import type { TrackSample } from './types';

/** A lap as numbers on the grid: where it starts and how it turns and climbs from there. */
export interface Profile {
  readonly step: number;
  /** Compass bearing at the first sample, radians. */
  readonly heading: number;
  /** Height at the first sample, metres. */
  readonly height: number;
  readonly curvature: readonly number[];
  /** The grade a rider feels at each sample. */
  readonly grade: readonly number[];
  /** The slope the road is drawn climbing by, where that is not the grade (a closed lap); absent: the grade. */
  readonly rise?: readonly number[];
}

/**
 * Rides a profile out into the world from the origin: trapezoid for heading and height, the
 * heading at the middle of each step for position.
 */
export function rideOut(profile: Profile): TrackSample[] {
  const { step, curvature: kappa, grade } = profile;
  const rise = profile.rise ?? grade;
  const count = kappa.length;
  const samples: TrackSample[] = [];
  let heading = profile.heading;
  let x = 0;
  let y = profile.height;
  let z = 0;
  for (let i = 0; i < count; i++) {
    samples.push({ s: i * step, x, y, z, heading, curvature: kappa[i]!, grade: grade[i]! });
    if (i === count - 1) break;
    const nextHeading = heading + ((kappa[i]! + kappa[i + 1]!) / 2) * step;
    const mid = (heading + nextHeading) / 2;
    x += Math.sin(mid) * step;
    z -= Math.cos(mid) * step;
    y += ((rise[i]! + rise[i + 1]!) / 2) * step;
    heading = nextHeading;
  }
  return samples;
}
