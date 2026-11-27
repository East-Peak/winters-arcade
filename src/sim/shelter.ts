import { TUNING, type WindTuning } from './tuning';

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
