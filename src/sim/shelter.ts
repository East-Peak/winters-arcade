import { TUNING, type DraftTuning, type WindTuning } from './tuning';

/**
 * The shape of the shelter a leader casts, from the leader's own road speed and the wind where
 * the leader is. One owner: the rules, the computer riders, the lab's bots and the drawn arrows
 * all ask here.
 */
export interface Shelter {
  /**
   * Sideways metres of the best spot per metre behind the leader, toward where the wind blows
   * (positive: toward +d, the rider's right). -1 to 1: never more sideways than back.
   */
  readonly shear: number;
  /** The box's length scale: above 1 into a headwind, below 1 with a tailwind. */
  readonly length: number;
}

/** Today's box: straight behind, as long as it always was. */
export const NO_SHELTER: Shelter = Object.freeze({ shear: 0, length: 1 });

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * The shelter of a leader going `roadSpeed` m/s with `head` m/s of headwind (negative: tailwind) and
 * `cross` m/s of wind toward its right. Air speed along the road is the road speed plus the
 * headwind, never below `minAirSpeed`; the shear is the crosswind over that; the length scale is
 * that air speed over the road speed. In calm air this is exactly NO_SHELTER.
 */
export function shelterOf(
  roadSpeed: number,
  head: number,
  cross: number,
  t: WindTuning = TUNING.wind,
): Shelter {
  const air = Math.max(roadSpeed + head, t.minAirSpeed);
  return {
    shear: clamp(cross / air, -1, 1),
    length: clamp(air / Math.max(roadSpeed, t.minAirSpeed), t.lengthMin, t.lengthMax),
  };
}

/**
 * The lane a rider should take to sit in the shelter of a leader at lane `leaderD`, `gap` metres
 * ahead, when it may only ride between `laneMin` and `laneMax`. The shelter has a width, so what
 * counts is where it OVERLAPS the road, not whether its centre is on it: the aim is the centre
 * when that is inside the overlap, else the nearest point `laneMargin` inside it. Null when the
 * overlap is too narrow to hold (under twice the margin).
 */
export function shelterLane(
  leaderD: number,
  gap: number,
  shelter: Shelter,
  laneMin: number,
  laneMax: number,
  draft: DraftTuning = TUNING.draft,
  t: WindTuning = TUNING.wind,
): number | null {
  const centre = leaderD + shelter.shear * gap;
  const half = draft.maxLateral * (1 - t.narrowAtFullShear * Math.abs(shelter.shear));
  const lo = Math.max(centre - half, laneMin);
  const hi = Math.min(centre + half, laneMax);
  if (hi - lo < 2 * t.laneMargin) return null;
  return clamp(centre, lo + t.laneMargin, hi - t.laneMargin);
}
