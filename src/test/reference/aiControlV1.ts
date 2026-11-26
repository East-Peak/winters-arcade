/*
 * A frozen copy of `aiControl` as it was before the rider brains (Goal A, track 2, step 2). A test
 * holds the brains' controls to exact equality with it, step for step, on every golden fixture.
 * Do not change it, and do not import it from the game. The AI numbers are the live ones.
 */
import { isHeld, TUNING } from '../../sim';
import { nextShowingAhead, occurrences } from '../../track/course';
import { sampleAt } from '../../track/query';
import { type Track } from '../../track/types';
import { AI } from '../../game/ai';
import { clamp, holdLaneSteer } from '../../game/dynamics';
import type { Control, Race } from '../../game/types';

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
export function referenceAiControl(index: number, race: Race, track: Track): Control {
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
