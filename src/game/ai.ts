import { isHeld, TUNING } from '../sim';
import { nextShowingAhead, occurrences } from '../track/course';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import { clamp, holdLaneSteer } from './dynamics';
import type { Control, Race } from './types';

/**
 * The AI policy's numbers, in one place so the balance lab can vary them (`--set AI.…`).
 * Metres, seconds and steer-per-metre as noted.
 */
export const AI = {
  /** AI riders keep to the legal lane: they never give the ref a reason. */
  laneMin: 0.7,
  /** Round 3: 3.3 (was 2.9), still on the tarmac (the edge is 3.5): room to pass a wheel on the feed side. */
  laneMax: 3.3,
  /** Looks for a wheel to follow this far up the road. */
  wheelRange: 10,
  /** Starts moving across for a bottle this far before the hand-up (round 3: 130, was 100). */
  bottleApproach: 130,
  /**
   * Round 3: 3.0 (was 2.8), well inside the soigneurs' side (the window opens at 1.8 m). Not
   * further out: at 3.2 the bunch leaves the middle lane so clear that the lab's masher and
   * cup-hunter win four times as often (info rows), a step between 2.9 and 3.0 of the same kind.
   */
  bottleLane: 3.0,
  /** Decides whether to come past a wheel when this close behind it… */
  passRange: 3.6,
  /** …from further back when the wheel is the player's… */
  playerPassRange: 9,
  /**
   * …and rides this far to one side of it to do so. Round 3: 0.65 m (round 2: 0.8, round 1:
   * 1.1). Over 150 varied rosters at 0.8 one bottle-taker in twenty ended inside the hand-up's
   * 1.8 m edge (at 0.9 one in eight, at 1.0 one in three): passing a wheel that is already on
   * the feed side leaves too little lane. Round 2's fit was a cliff edge that only the default
   * roster could not see (src/lab/feed.test.ts now rides varied ones). With 0.65, a lane up to
   * 3.3 m, the bottle lane at 3.0 m and 130 m of approach, the neighbours (passRoom 0.6 to 0.7,
   * laneMax 3.1 to 3.5, bottle lane 2.9 to 3.2, approach 110 m and more) stay near or above
   * 98 % (a casual player, a rolling roadblock, is the hardest case at about 98 %). What no
   * number fixes: a wheel between 1.8 and 2.45 m is passed on the inside, off the feed side.
   * A narrower pass is a closer one, but the lab finds no more riders truly stuck.
   */
  passRoom: 0.65,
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
  // The feed zone this rider is heading for: one whose bottle they have not been handed yet.
  if (profile.takesBottle) {
    for (const f of occurrences(track.course, 'feed')) {
      if (
        !me.bottlesTaken.includes(f.occurrence) &&
        me.s > f.handUp - AI.bottleApproach &&
        me.s < f.handUp + TUNING.feed.halfLength
      ) {
        target = AI.bottleLane;
        break;
      }
    }
  }
  // An espresso just ahead and nearly in line: swing over for it, like anyone would.
  if (me.effort.matches < TUNING.effort.maxMatches) {
    const cup = race.pickups.find(
      (p) =>
        !p.taken &&
        Math.abs(p.d - me.d) < AI.cupReach &&
        nextShowingAhead(track.course, p.s, me.s) - me.s < AI.cupRange,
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
