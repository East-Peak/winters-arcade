import { AI } from '../ai';
import { ceilingBehind } from '../brake';
import { GAME } from '../config';
import { comesThrough } from './comesThrough';
import type { Rider } from '../types';
import type { BrainView } from './view';

/**
 * The braking channel, over every intent's control: the speed ceiling for a slower wheel in this
 * rider's line, within AI.brakeDecel and AI.brakeRange; undefined when nothing asks it to slow.
 * `steer` is what the intent has asked for this step: a wheel the rider will have steered clear
 * of by the time it reaches it (a rider moving across for a bottle or a cup, a pass) is not in
 * its line. A rider who comes through (it is attacking, has no wheel to sit on, or is in its turn
 * at the front) brakes for none, and nobody brakes for a wheel the ref holds or the player rides.
 */
export function anticipate(
  { index, me, race, wheel }: BrainView,
  steer: number,
  lane?: number,
): number | undefined {
  const ceiling = ceilingBehind(me, race.riders, AI.brakeDecel, {
    range: AI.brakeRange,
    goneRound: true,
    lateral: steer * GAME.steering.speed,
    // A rider in a wheel's shelter holds the gap to it, however far to the side the shelter is.
    ...(race.wind.speed > 0 &&
    wheel &&
    wheel.lane !== null &&
    me.profile.drafts &&
    following(lane, wheel.lane)
      ? { sheltering: race.riders[wheel.index] as Rider }
      : {}),
  });
  // The geometry first: most steps there is nothing to slow for, and it is cheaper to ask.
  if (ceiling >= me.v) return undefined;
  return comesThrough(index, race, false) ? undefined : ceiling;
}

/** The rider's final lane is that wheel's shelter (within this many metres), so it is following it. */
const FOLLOWING = 0.2;

/** Is the lane the rider is actually steering for the wheel's shelter, not a cup's or a bottle's? */
function following(lane: number | undefined, shelter: number): boolean {
  return lane !== undefined && Math.abs(lane - shelter) <= FOLLOWING;
}
