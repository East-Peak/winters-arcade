import { TUNING } from '../../sim';
import { nextShowingAhead, occurrences } from '../../track/course';
import { AI } from '../ai';
import type { Control, Race } from '../types';
import type { Intent } from './intent';
import { steerToward, type BrainView } from './view';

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

/** Each layer is given the lane chosen so far and returns the lane it wants instead (or the same). */
type LaneLayer = (view: BrainView, lane: number) => number;

/** Wheel-followers sit in the lane of the rider ahead. */
const followWheel: LaneLayer = ({ me, wheel }, lane) =>
  me.profile.drafts && wheel ? wheel.d : lane;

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
 * The lane layers, in the order they apply: each overrides the one before. A rider's own lane
 * is where it starts. The order is the precedence (see ai.test.ts).
 */
export const LANE_LAYERS: readonly LaneLayer[] = [followWheel, takeBottle, takeCup, passWheel];

/** The lane this rider is steering for: its own, then each layer's say in turn. */
export function rideLane(view: BrainView): number {
  return LANE_LAYERS.reduce((lane, layer) => layer(view, lane), view.me.profile.lane);
}

/** The separate attack channel: press the button when the rider's script says it is time. */
export function attackNow({ me }: BrainView): boolean {
  const next = me.profile.attacksAt[me.attacksUsed];
  return next !== undefined && me.s >= next;
}

/**
 * Today's policy as one rider's brain: ride the lane the layers choose, and attack where the
 * script says. Stateless: it reads only the race.
 */
export function ride(view: BrainView): Control {
  return { steer: steerToward(view, rideLane(view)), action: attackNow(view) };
}

/** `ride` as an intent: no memory, never hands over to another intent. */
export const rideIntent: Intent = {
  think: (view) => ({ control: ride(view) }),
};
