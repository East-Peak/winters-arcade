import { TUNING, type EffortTuning } from './tuning';

export interface Effort {
  readonly legs: number;
  readonly matches: number;
  readonly attackTimeLeft: number;
}

export function newEffort(matches: number = TUNING.effort.startMatches): Effort {
  return { legs: 1, matches, attackTimeLeft: 0 };
}

export function canAttack(e: Effort): boolean {
  return e.matches > 0 && e.attackTimeLeft <= 0;
}

/** Spends one match and some legs (floored at 0); a no-op (same object) if not allowed. */
export function attack(e: Effort, t: EffortTuning = TUNING.effort): Effort {
  if (!canAttack(e)) return e;
  return {
    legs: Math.max(0, e.legs - t.attackMatchCost),
    matches: e.matches - 1,
    attackTimeLeft: t.attackDuration,
  };
}

export function drinkBottle(e: Effort, t: EffortTuning = TUNING.effort): Effort {
  return { ...e, legs: Math.min(1, e.legs + t.bottleLegs) };
}

export function powerMultiplier(e: Effort, t: EffortTuning = TUNING.effort): number {
  const attacking = e.attackTimeLeft > 0 ? t.attackPower : 1;
  const fatigue =
    e.legs >= t.fatigueThreshold
      ? 1
      : t.fatigueFloor + ((1 - t.fatigueFloor) * e.legs) / t.fatigueThreshold;
  return attacking * fatigue;
}

/**
 * Advances effort by dt. On descents steeper than recoveryGrade legs recover at
 * recoveryRate and no drain applies (recovery is the net rate); otherwise legs
 * drain, reduced by draft in proportion to draftReduction / maxDraft (0.30).
 */
export function tickEffort(
  e: Effort,
  dt: number,
  load: { readonly grade: number; readonly draftReduction: number },
  t: EffortTuning = TUNING.effort,
  maxDraftReduction: number = TUNING.draft.maxReduction,
): Effort {
  const attackTimeLeft = Math.max(0, e.attackTimeLeft - dt);
  let rate: number;
  if (load.grade < t.recoveryGrade) {
    rate = t.recoveryRate;
  } else {
    const raw = t.baseDrain + t.climbDrain * Math.max(0, load.grade);
    rate = -raw * (1 - t.draftSaving * (load.draftReduction / maxDraftReduction));
  }
  const legs = Math.min(1, Math.max(0, e.legs + rate * dt));
  return { ...e, legs, attackTimeLeft };
}
