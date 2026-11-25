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
 * Advances effort by dt. Easing off recovers at easeRecovery whatever the road does.
 * Otherwise: on descents steeper than recoveryGrade legs recover at recoveryRate;
 * elsewhere they drain (less in a draft, by draftSaving) and a draft also gives a
 * little back (draftRecovery) — so sitting in on the flat slowly refills Legs, while a
 * steep ramp still costs you even in the wheels. Callers must use a fixed timestep;
 * non-finite or non-positive dt is ignored.
 */
export function tickEffort(
  e: Effort,
  dt: number,
  load: { readonly grade: number; readonly draftReduction: number; readonly easing?: boolean },
  t: EffortTuning = TUNING.effort,
): Effort {
  if (!Number.isFinite(dt) || dt <= 0) return e;
  const left = e.attackTimeLeft - dt;
  const attackTimeLeft = left <= 1e-9 ? 0 : left; // snap float residue
  let rate: number;
  if (load.easing) {
    rate = t.easeRecovery;
  } else if (load.grade < t.recoveryGrade) {
    rate = t.recoveryRate;
  } else {
    const draftRatio = Math.min(1, Math.max(0, load.draftReduction / TUNING.draft.maxReduction));
    const raw = t.baseDrain + t.climbDrain * Math.max(0, load.grade);
    // Shelter gives Legs back on the flat and on gentle slopes, fading to nothing by
    // draftRecoveryMaxGrade: on a real ramp the wheels only make it hurt less.
    const gentle = Math.max(0, 1 - Math.max(0, load.grade) / t.draftRecoveryMaxGrade);
    rate = -raw * (1 - t.draftSaving * draftRatio) + t.draftRecovery * draftRatio * gentle;
  }
  const legs = Math.min(1, Math.max(0, e.legs + rate * dt));
  return { ...e, legs, attackTimeLeft };
}
