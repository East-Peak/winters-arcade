import { TUNING } from '../../sim';
import { nextShowingAhead, occurrences } from '../../track/course';
import { AI } from '../ai';
import type { Control } from '../types';
import { comesThrough } from './comesThrough';
import type { Intent } from './intent';
import { steerToward, type BrainView } from './view';

/** Each layer is given the lane chosen so far and returns the lane it wants instead (or the same). */
type LaneLayer = (view: BrainView, lane: number) => number;

/** Wheel-followers sit in the lane of the rider ahead. */
const followWheel: LaneLayer = ({ me, wheel }, lane) =>
  me.profile.drafts && wheel && wheel.lane !== null ? wheel.lane : lane;

/** The feed zone this rider is heading for: one whose bottle they have not been handed yet. */
const takeBottle: LaneLayer = ({ me, track }, lane) => {
  if (!me.profile.takesBottle) return lane;
  for (const f of occurrences(track.course, 'feed')) {
    if (
      !me.bottlesTaken.includes(f.occurrence) &&
      me.s > f.handUp - AI.bottleApproach &&
      me.s < f.handUp + TUNING.feed.halfLength
    ) {
      return AI.bottleLane;
    }
  }
  return lane;
};

/** An espresso just ahead and nearly in line: swing over for it, like anyone would. */
const takeCup: LaneLayer = ({ me, race, track }, lane) => {
  if (me.effort.matches >= TUNING.effort.maxMatches) return lane;
  const cup = race.pickups.find(
    (p) =>
      !p.taken &&
      Math.abs(p.d - me.d) < AI.cupReach &&
      nextShowingAhead(track.course, p.s, me.s) - me.s < AI.cupRange,
  );
  return cup ? cup.d : lane;
};

/** Go round the player early, before running up their wheel: nobody waits behind them. */
const passWheel: LaneLayer = ({ index, me, race, wheel }, lane) => {
  const range = wheel?.isPlayer ? AI.playerPassRange : AI.passRange;
  if (!wheel || wheel.gap >= range || !comesThrough(index, race, wheel.held || wheel.isPlayer)) {
    return lane;
  }
  // Commit to the side already taken; pick one only when sitting dead behind the wheel.
  const offset = me.d - wheel.d;
  let side = Math.abs(offset) > 0.15 ? Math.sign(offset) : wheel.d > 1.8 ? -1 : 1;
  if (wheel.d + side * AI.passRoom > AI.laneMax || wheel.d + side * AI.passRoom < AI.laneMin)
    side = -side;
  return wheel.d + side * AI.passRoom;
};

/**
 * The lane this rider is steering for: its own, then each layer's say in turn, each overriding the
 * one before (the order is the precedence, pinned by ai.test.ts). Written out in a line rather than
 * looped over a table of layers: it is the hottest code in the sim, and a call through an array
 * of functions cannot be inlined.
 */
export function rideLane(view: BrainView): number {
  let lane = view.me.profile.lane;
  lane = followWheel(view, lane);
  lane = takeBottle(view, lane);
  lane = takeCup(view, lane);
  return passWheel(view, lane);
}

/** The separate attack channel: press the button when the rider's script says it is time. */
export function attackNow({ me }: BrainView): boolean {
  const next = me.profile.attacksAt[me.attacksUsed];
  return next !== undefined && me.s >= next;
}

/**
 * Today's policy as one rider's brain: ride the lane the layers choose, and attack where the
 * script says. Stateless: it reads only the race. (Braking is a channel over every intent: see
 * `think`.)
 */
export function ride(view: BrainView): Control {
  return { steer: steerToward(view, rideLane(view)), action: attackNow(view) };
}

/** `ride` as an intent: no memory, never hands over to another intent. */
export const rideIntent: Intent = {
  think: (view) => {
    const lane = rideLane(view);
    return { control: { steer: steerToward(view, lane), action: attackNow(view) }, lane };
  },
};
