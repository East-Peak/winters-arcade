import { isHeld } from '../../sim';
import { sampleAt } from '../../track/query';
import type { Track } from '../../track/types';
import { AI } from '../ai';
import { clamp, holdLaneSteer } from '../dynamics';
import type { Race, Rider } from '../types';

/** The nearest rider ahead, within looking range. */
export interface Wheel {
  gap: number;
  d: number;
  /** The rider ahead is being held by the moto: go round. */
  held: boolean;
  /** The rider ahead is the player: never sit behind them as a rolling roadblock. */
  isPlayer: boolean;
}

/** What one rider's brain looks at for one step. */
export interface BrainView {
  readonly index: number;
  readonly me: Rider;
  readonly race: Race;
  readonly track: Track;
  /** The nearest wheel up to AI.wheelRange ahead, or null. */
  readonly wheel: Wheel | null;
}

/** The view for the rider at `index`, or null if there is no such rider. */
export function viewOf(index: number, race: Race, track: Track): BrainView | null {
  const me = race.riders[index];
  if (!me) return null;
  let ahead: Wheel | null = null;
  race.riders.forEach((other, i) => {
    const gap = other.s - me.s;
    if (i === index || gap <= 0 || gap > AI.wheelRange) return;
    if (!ahead || gap < ahead.gap)
      ahead = { gap, d: other.d, held: isHeld(other.penalty), isPlayer: other.isPlayer };
  });
  return { index, me, race, track, wheel: ahead as Wheel | null };
}

/**
 * The steer that takes a rider to `lane`, with the feed-forward against the corner so the lane
 * holds through the sweeps. The lane is kept inside the legal one first.
 */
export function steerToward(view: BrainView, lane: number): number {
  const { me, track } = view;
  const target = clamp(lane, AI.laneMin, AI.laneMax);
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  return clamp((target - me.d) * AI.steerGain + hold, -1, 1);
}
