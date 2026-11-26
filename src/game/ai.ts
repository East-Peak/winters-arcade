import { inFeedWindow, isHeld, TUNING } from '../sim';
import { sampleAt, type Track } from '../track';
import { clamp, holdLaneSteer } from './dynamics';
import type { Control, Race } from './types';

/** AI riders keep to the legal lane: they never give the ref a reason. */
const LANE_MIN = 0.7;
const LANE_MAX = 2.9;
/** Looks for a wheel to follow this far up the road. */
const WHEEL_RANGE = 10;
/** Starts moving across for a bottle this far before the hand-up. */
const BOTTLE_APPROACH = 70;
const BOTTLE_LANE = 2.5;
/** Decides whether to come past a wheel when this close behind it… */
const PASS_RANGE = 3.6;
/** …from further back when the wheel is the player's… */
const PLAYER_PASS_RANGE = 9;
/** …and rides this far to one side of it to do so. */
const PASS_ROOM = 1.1;
/** Wheel-followers take a turn coming through for this long in every rotation. */
const ROTATION = { period: 12, turn: 3.5, stagger: 2.3 } as const;
const STEER_GAIN = 1.4;

interface Wheel {
  gap: number;
  d: number;
  /** The rider ahead is being held by the moto: go round. */
  held: boolean;
  /** The rider ahead is the player: never sit behind them as a rolling roadblock. */
  isPlayer: boolean;
}

/**
 * Does this rider come past the wheel ahead, or sit on it? Riders who don't draft always
 * come through; wheel-followers do when they are attacking, when the wheel is stuck with
 * the ref, or when it is their turn in the rotation. Decided from the clock and the
 * rider's own state — never from the wheel's exact position — so it cannot flicker.
 */
function comesThrough(index: number, race: Race, wheelHeld: boolean): boolean {
  const me = race.riders[index];
  if (!me) return false;
  if (!me.profile.drafts || wheelHeld || me.effort.attackTimeLeft > 0) return true;
  return (race.time + index * ROTATION.stagger) % ROTATION.period < ROTATION.turn;
}

/** AI riders go for a pick-up this far ahead (m) if it is no further than this to one side (m). */
const CUP_RANGE = 30;
const CUP_REACH = 1.1;

/**
 * One AI rider's decision for this step: a small, stateless policy. Follow a wheel if
 * you're that sort of rider, swing right for a bottle if you want one, pull out when
 * you'd otherwise run into someone, and burn a match where your script says so.
 */
export function aiControl(index: number, race: Race, track: Track): Control {
  const me = race.riders[index];
  if (!me) return { steer: 0, action: false };
  const { profile } = me;
  const handUp = track.landmarks.feedHandUp;

  let ahead: Wheel | null = null;
  race.riders.forEach((other, i) => {
    const gap = other.s - me.s;
    if (i === index || gap <= 0 || gap > WHEEL_RANGE) return;
    if (!ahead || gap < ahead.gap)
      ahead = { gap, d: other.d, held: isHeld(other.penalty), isPlayer: other.isPlayer };
  });
  const wheel = ahead as Wheel | null;

  let target = profile.lane;
  if (profile.drafts && wheel) target = wheel.d;
  const wantsBottle = profile.takesBottle && !me.bottleTaken;
  if (wantsBottle && me.s > handUp - BOTTLE_APPROACH && me.s < handUp + TUNING.feed.halfLength) {
    target = BOTTLE_LANE;
  }
  // An espresso just ahead and nearly in line: swing over for it, like anyone would.
  if (me.effort.matches < TUNING.effort.maxMatches) {
    const cup = race.pickups.find(
      (p) => !p.taken && p.s > me.s && p.s - me.s < CUP_RANGE && Math.abs(p.d - me.d) < CUP_REACH,
    );
    if (cup) target = cup.d;
  }
  // Go round the player early, before running up their wheel: nobody waits behind them.
  const range = wheel?.isPlayer ? PLAYER_PASS_RANGE : PASS_RANGE;
  if (wheel && wheel.gap < range && comesThrough(index, race, wheel.held || wheel.isPlayer)) {
    // Commit to the side already taken; pick one only when sitting dead behind the wheel.
    const offset = me.d - wheel.d;
    let side = Math.abs(offset) > 0.15 ? Math.sign(offset) : wheel.d > 1.8 ? -1 : 1;
    if (wheel.d + side * PASS_ROOM > LANE_MAX || wheel.d + side * PASS_ROOM < LANE_MIN)
      side = -side;
    target = wheel.d + side * PASS_ROOM;
  }
  target = clamp(target, LANE_MIN, LANE_MAX);

  // Feed-forward against the corner so the lane holds through the sweeps.
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  const steer = clamp((target - me.d) * STEER_GAIN + hold, -1, 1);

  const grab = wantsBottle && inFeedWindow(me, { handUpS: handUp });
  const nextAttack = profile.attacksAt[me.attacksUsed];
  const attack = nextAttack !== undefined && me.s >= nextAttack;
  return { steer, action: grab || attack };
}
