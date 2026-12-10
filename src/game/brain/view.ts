import { widthBounds } from '../widthRace';
import { packLanes } from '../megaPack';
import { isHeld, NO_SHELTER, shelterLane, TUNING } from '../../sim';
import { sampleAt } from '../../track/query';
import type { Track } from '../../track/types';
import { AI } from '../ai';
import { sheltersOf } from '../shelters';
import { clamp, holdLaneSteer } from '../dynamics';
import type { Race, Rider } from '../types';

/** The nearest rider ahead, within looking range. */
export interface Wheel {
  /** Which rider it is (roster index). */
  index: number;
  gap: number;
  d: number;
  /**
   * The lane that puts this rider in the wheel's shelter: the wheel's own lane in calm air, swung
   * downwind in a crosswind. Null when that lane is off the legal road: no shelter to be had here.
   */
  lane: number | null;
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

/** A rider keeps the wheel it chose for at least this long (s) before it will switch. */
export const WHEEL_HOLD = 1;

/** The view for the rider at `index`, or null if there is no such rider. */
export function viewOf(index: number, race: Race, track: Track): BrainView | null {
  const me = race.riders[index];
  if (!me) return null;
  const shelters = sheltersOf(race, track);
  if (!shelters) {
    // Calm air: the nearest wheel up the road, straight behind it.
    let wheel: Wheel | null = null;
    let nearest: number = AI.wheelRange;
    for (let i = 0; i < race.riders.length; i++) {
      const other = race.riders[i] as Rider;
      const gap = other.s - me.s;
      // The first of equals wins, as the rider up the road in roster order always has.
      if (i === index || gap <= 0 || gap > nearest || (wheel !== null && gap >= wheel.gap))
        continue;
      wheel = {
        index: i,
        gap,
        d: other.d,
        lane: other.d,
        held: isHeld(other.penalty),
        isPlayer: other.isPlayer,
      };
      nearest = gap;
    }
    return { index, me, race, track, wheel };
  }
  // In the wind the wheel to ride is the nearest one whose shelter this rider can reach (the lane
  // is on the legal road), and it is kept for WHEEL_HOLD seconds so the rider does not chatter
  // between two. With none to reach, the nearest wheel is still braked for: it just is not aimed at.
  const kept = me.brain.memory.wheel;
  const since = me.brain.memory.since ?? -Infinity;
  let wheel: Wheel | null = null;
  let nearestWheel: Wheel | null = null;
  let keptWheel: Wheel | null = null;
  for (let i = 0; i < race.riders.length; i++) {
    const other = race.riders[i] as Rider;
    const gap = other.s - me.s;
    if (i === index || gap <= 0 || gap > AI.wheelRange) continue;
    // Where the shelter overlaps the legal road, not whether its centre is on it.
    const spot =
      gap < TUNING.draft.minGap
        ? null
        : TUNING.wind.followShelter !== 1
          ? other.d
          : shelterLane(
              other.d,
              gap,
              shelters[i] ?? NO_SHELTER,
              (track.widthProfile
                ? widthBounds(track, me.s)
                : packLanes(track.course, race.riders.length)
              ).min,
              (track.widthProfile
                ? widthBounds(track, me.s)
                : packLanes(track.course, race.riders.length)
              ).max,
            );
    const reachable = spot !== null;
    const candidate: Wheel = {
      index: i,
      gap,
      d: other.d,
      lane: reachable ? spot : null,
      held: isHeld(other.penalty),
      isPlayer: other.isPlayer,
    };
    if (nearestWheel === null || gap < nearestWheel.gap) nearestWheel = candidate;
    if (!reachable) continue;
    if (wheel === null || gap < wheel.gap) wheel = candidate;
    if (i === kept && race.time - since < WHEEL_HOLD) keptWheel = candidate;
  }
  return { index, me, race, track, wheel: keptWheel ?? wheel ?? nearestWheel };
}

/**
 * The steer that takes a rider to `lane`, with the feed-forward against the corner so the lane
 * holds through the sweeps. The lane is kept inside the legal one first.
 */
export function steerToward(view: BrainView, lane: number): number {
  const { me, track } = view;
  const bounds = track.widthProfile
    ? widthBounds(track, me.s)
    : packLanes(track.course, view.race.riders.length);
  const target = clamp(lane, bounds.min, bounds.max);
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  return clamp((target - me.d) * AI.steerGain + hold, -1, 1);
}
