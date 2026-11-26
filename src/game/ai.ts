import { isHeld, TUNING } from '../sim';
import { sampleAt, type Track } from '../track';
import { clamp, holdLaneSteer } from './dynamics';
import type { Control, Race } from './types';

/**
 * The AI policy's numbers, in one place so the balance lab can vary them (`--set AI.…`).
 * Metres, seconds and steer-per-metre as noted.
 */
export const AI = {
  /** AI riders keep to the legal lane: they never give the ref a reason. */
  laneMin: 0.7,
  laneMax: 2.9,
  /** Looks for a wheel to follow this far up the road. */
  wheelRange: 10,
  /** Starts moving across for a bottle this far before the hand-up. */
  bottleApproach: 100,
  bottleLane: 2.8,
  /** Decides whether to come past a wheel when this close behind it… */
  passRange: 3.6,
  /** …from further back when the wheel is the player's… */
  playerPassRange: 9,
  /**
   * …and rides this far to one side of it to do so. Round 2: 0.8 m (was 1.1), and bottle-takers
   * start across 100 m before the hand-up (was 70) to 2.8 m (was 2.5): passing the player's
   * feed-side wheel then leaves them inside the hand-up's 1.8 m edge, so every bottle-taker
   * gets one in a default race (feedZone.test). The values are a deterministic fit, not a law:
   * 1.0 or 1.1 m can leave one rider just short, and 0.6 can lock two riders alongside.
   */
  passRoom: 0.8,
  /** Wheel-followers take a turn coming through for this long in every rotation. */
  rotation: { period: 12, turn: 3.5, stagger: 2.3 },
  steerGain: 1.4,
  /** AI riders go for a pick-up this far ahead (m) if it is no further than this to one side (m). */
  cupRange: 30,
  cupReach: 1.1,
} as const;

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
  return (race.time + index * AI.rotation.stagger) % AI.rotation.period < AI.rotation.turn;
}

/**
 * One AI rider's decision for this step: a small, stateless policy. Follow a wheel if
 * you're that sort of rider, swing right for the hand-up if you want a bottle, pull out when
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
    if (i === index || gap <= 0 || gap > AI.wheelRange) return;
    if (!ahead || gap < ahead.gap)
      ahead = { gap, d: other.d, held: isHeld(other.penalty), isPlayer: other.isPlayer };
  });
  const wheel = ahead as Wheel | null;

  let target = profile.lane;
  if (profile.drafts && wheel) target = wheel.d;
  const wantsBottle = profile.takesBottle && !me.bottleTaken;
  if (wantsBottle && me.s > handUp - AI.bottleApproach && me.s < handUp + TUNING.feed.halfLength) {
    target = AI.bottleLane;
  }
  // An espresso just ahead and nearly in line: swing over for it, like anyone would.
  if (me.effort.matches < TUNING.effort.maxMatches) {
    const cup = race.pickups.find(
      (p) =>
        !p.taken && p.s > me.s && p.s - me.s < AI.cupRange && Math.abs(p.d - me.d) < AI.cupReach,
    );
    if (cup) target = cup.d;
  }
  // Go round the player early, before running up their wheel: nobody waits behind them.
  const range = wheel?.isPlayer ? AI.playerPassRange : AI.passRange;
  if (wheel && wheel.gap < range && comesThrough(index, race, wheel.held || wheel.isPlayer)) {
    // Commit to the side already taken; pick one only when sitting dead behind the wheel.
    const offset = me.d - wheel.d;
    let side = Math.abs(offset) > 0.15 ? Math.sign(offset) : wheel.d > 1.8 ? -1 : 1;
    if (wheel.d + side * AI.passRoom > AI.laneMax || wheel.d + side * AI.passRoom < AI.laneMin)
      side = -side;
    target = wheel.d + side * AI.passRoom;
  }
  target = clamp(target, AI.laneMin, AI.laneMax);

  // Feed-forward against the corner so the lane holds through the sweeps.
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  const steer = clamp((target - me.d) * AI.steerGain + hold, -1, 1);

  const nextAttack = profile.attacksAt[me.attacksUsed];
  const attack = nextAttack !== undefined && me.s >= nextAttack;
  return { steer, action: attack };
}
