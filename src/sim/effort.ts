import { TUNING, type EffortTuning } from './tuning';

/**
 * Two separate things a rider spends.
 *
 * **Legs** are stamina: pushing on spends them, and they come back by themselves —
 * slowly when cruising, faster in the wheels, on a descent, or when easing off.
 *
 * **Matches** are boosts: a limited count, burnt one at a time and only on purpose.
 * They never recharge on their own; the race hands them out (the KOM, pick-ups on the
 * road). Burning another while one is still alight stacks them, up to a limit.
 */
export interface Effort {
  readonly legs: number;
  readonly matches: number;
  readonly attackTimeLeft: number;
  /** How many boosts are alight at once: 0 when not boosting. */
  readonly stack: number;
}

export function newEffort(matches: number = TUNING.effort.startMatches): Effort {
  return { legs: 1, matches, attackTimeLeft: 0, stack: 0 };
}

/** A boost can be lit with a match in hand, and stacked while one burns, up to maxStack. */
export function canAttack(e: Effort, t: EffortTuning = TUNING.effort): boolean {
  if (e.matches <= 0) return false;
  return e.attackTimeLeft <= 0 || e.stack < t.maxStack;
}

/**
 * Burns one match: lights a boost, or stacks it on the one already burning. Boosts share one
 * timer, set to the larger of what remains and the base duration times `scale` (the place of
 * ignition: a launch pad's, 1 anywhere else). What remains is never multiplied, and a boost
 * lit off a pad never shortens a longer timer. With scale 1 this is the base duration, as it
 * always was (what remains is never more than that). Costs no Legs. A no-op (same object) if
 * not allowed.
 */
export function attack(e: Effort, t: EffortTuning = TUNING.effort, scale = 1): Effort {
  if (!canAttack(e, t)) return e;
  return {
    legs: Math.max(0, e.legs - t.attackMatchCost),
    matches: e.matches - 1,
    attackTimeLeft: Math.max(e.attackTimeLeft, t.attackDuration * scale),
    stack: e.attackTimeLeft > 0 ? e.stack + 1 : 1,
  };
}

/** A pick-up or a prize: one more match, up to the most a rider can carry. */
export function gainMatch(e: Effort, t: EffortTuning = TUNING.effort): Effort {
  return e.matches >= t.maxMatches ? e : { ...e, matches: e.matches + 1 };
}

export function drinkBottle(e: Effort, t: EffortTuning = TUNING.effort): Effort {
  return { ...e, legs: Math.min(1, e.legs + t.bottleLegs) };
}

/** Enough in the Legs to push on. */
export function canPush(e: Effort, t: EffortTuning = TUNING.effort): boolean {
  return e.legs > t.pushFloor;
}

/** What tired Legs do to power: nothing above the threshold, less and less below it. */
export function fatigueMultiplier(e: Effort, t: EffortTuning = TUNING.effort): number {
  return e.legs >= t.fatigueThreshold
    ? 1
    : t.fatigueFloor + ((1 - t.fatigueFloor) * e.legs) / t.fatigueThreshold;
}

export function powerMultiplier(e: Effort, t: EffortTuning = TUNING.effort): number {
  const boosting =
    e.attackTimeLeft > 0 ? t.attackPower + t.stackPower * (Math.max(1, e.stack) - 1) : 1;
  return boosting * fatigueMultiplier(e, t);
}

export interface EffortLoad {
  readonly grade: number;
  readonly draftReduction: number;
  /** Easing off the pedals: the fastest way to get Legs back. */
  readonly easing?: boolean;
  /** Pushing on: the one thing that really spends Legs. */
  readonly pushing?: boolean;
  /**
   * How much slower the Legs drain (above 1) or faster (below 1): a rider's endurance. Only a
   * drain is scaled, never recovery. Missing is 1, which changes nothing.
   */
  readonly endurance?: number;
}

/**
 * Advances effort by dt.
 * - Easing off: Legs return at easeRecovery, whatever the road does.
 * - Pushing: Legs drain at pushDrain (less in the wheels, by pushDraftSaving), plus the climb.
 * - Cruising: on a descent steeper than recoveryGrade Legs return at recoveryRate;
 *   elsewhere they creep back at cruiseRecovery, more in a draft (draftRecovery, fading
 *   out by draftRecoveryMaxGrade), less the cost of the climb (climbDrain × grade, cut by
 *   draftSaving in the wheels) — so a steep ramp in the wind still costs a little.
 * Callers must use a fixed timestep; non-finite or non-positive dt is ignored.
 */
export function tickEffort(
  e: Effort,
  dt: number,
  load: EffortLoad,
  t: EffortTuning = TUNING.effort,
): Effort {
  if (!Number.isFinite(dt) || dt <= 0) return e;
  const left = e.attackTimeLeft - dt;
  const attackTimeLeft = left <= 1e-9 ? 0 : left; // snap float residue
  const draftRatio = Math.min(1, Math.max(0, load.draftReduction / TUNING.draft.maxReduction));
  const climb = t.climbDrain * Math.max(0, load.grade) * (1 - t.draftSaving * draftRatio);
  let rate: number;
  if (load.easing) {
    rate = t.easeRecovery;
  } else if (load.pushing) {
    rate = -t.pushDrain * (1 - t.pushDraftSaving * draftRatio) - climb;
  } else if (load.grade < t.recoveryGrade) {
    rate = t.recoveryRate;
  } else {
    const gentle = Math.max(0, 1 - Math.max(0, load.grade) / t.draftRecoveryMaxGrade);
    rate = t.cruiseRecovery + t.draftRecovery * draftRatio * gentle - climb;
  }
  if (rate < 0 && load.endurance !== undefined) rate /= load.endurance;
  const legs = Math.min(1, Math.max(0, e.legs + rate * dt));
  return { ...e, legs, attackTimeLeft, stack: attackTimeLeft > 0 ? e.stack : 0 };
}
