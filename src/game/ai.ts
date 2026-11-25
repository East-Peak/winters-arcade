import { inFeedWindow, TUNING } from '../sim';
import { sampleAt, type Track } from '../track';
import { GAME } from './config';
import { clamp } from './dynamics';
import type { Control, Race } from './types';

/** AI riders keep to the legal lane: they never give the ref a reason. */
const LANE_MIN = 0.7;
const LANE_MAX = 2.9;
/** Looks for a wheel to follow this far up the road. */
const WHEEL_RANGE = 10;
/** Starts moving across for a bottle this far before the hand-up. */
const BOTTLE_APPROACH = 70;
const BOTTLE_LANE = 2.5;
/** Pulls out to pass when this close to a slower wheel dead ahead. */
const PASS_GAP = 2.6;
const PASS_WIDTH = 0.7;
const STEER_GAIN = 1.4;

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

  let ahead: { gap: number; d: number; v: number } | null = null;
  race.riders.forEach((other, i) => {
    const gap = other.s - me.s;
    if (i === index || gap <= 0 || gap > WHEEL_RANGE) return;
    if (!ahead || gap < ahead.gap) ahead = { gap, d: other.d, v: other.v };
  });
  const wheel = ahead as { gap: number; d: number; v: number } | null;

  let target = profile.lane;
  if (profile.drafts && wheel) target = wheel.d;
  const wantsBottle = profile.takesBottle && !me.bottleTaken;
  if (wantsBottle && me.s > handUp - BOTTLE_APPROACH && me.s < handUp + TUNING.feed.halfLength)
    target = BOTTLE_LANE;
  if (
    wheel &&
    wheel.gap < PASS_GAP &&
    Math.abs(wheel.d - me.d) < PASS_WIDTH &&
    me.v >= wheel.v - 0.2
  ) {
    target = wheel.d + (wheel.d > 1.8 ? -1 : 1);
  }
  target = clamp(target, LANE_MIN, LANE_MAX);

  // Feed-forward against the corner so the lane holds through the sweeps.
  const { curvature } = sampleAt(track, me.s);
  const hold = (curvature * me.v * me.v * GAME.steering.cornerDrift) / GAME.steering.speed;
  const steer = clamp((target - me.d) * STEER_GAIN + hold, -1, 1);

  const grab = wantsBottle && inFeedWindow(me, { handUpS: handUp });
  const nextAttack = profile.attacksAt[me.attacksUsed];
  const attack = nextAttack !== undefined && me.s >= nextAttack;
  return { steer, action: grab || attack };
}
