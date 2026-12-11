import type { Effort } from './effort';
import { TUNING } from './tuning';

export type EffortReason = 'draft' | 'coasting' | 'wind';
export interface EffortFlow {
  readonly rate: number;
  readonly reason: EffortReason;
}

/** Leg-funded power / assisted sustainable power, shared by players and rivals.
 * Modest tempo overload costs little; deliberate Push reaches the legacy drain.
 * Matches already have a finite budget, so their extra power cannot multiply that bill.
 * Full-shelter tempo (98% power) refills empty legs in 19 seconds, close to legacy Ease. */
export function sitInRate(relativePower: number, endurance = 1, draft = 0): number {
  const load = Math.max(0, relativePower);
  if (load <= 1) {
    const spare = 1 - load;
    // Smooth saturation: 98% tempo refills in 19 s; coasting in 15.4 s.
    // The 0.5% scale avoids the infinite slope of a fractional-power curve at neutral.
    return (0.065 * 1.005 * spare) / (spare + 0.005);
  }
  const excess = load - 1;
  const tempoDrain = 0.0005 * Math.min(1, excess / 0.05);
  const pushDrain = TUNING.effort.pushDrain * Math.min(1, (excess / 0.35) ** 4);
  const shelter = Math.min(1, Math.max(0, draft / TUNING.draft.maxReduction));
  return (
    (-Math.max(tempoDrain, pushDrain) * (1 - TUNING.effort.pushDraftSaving * shelter)) / endurance
  );
}

export function tickSitInEffort(
  e: Effort,
  dt: number,
  relativePower: number,
  endurance = 1,
  draft = 0,
): Effort {
  if (!Number.isFinite(dt) || dt <= 0) return e;
  const left = e.attackTimeLeft - dt;
  const attackTimeLeft = left <= 1e-9 ? 0 : left;
  return {
    ...e,
    legs: Math.min(1, Math.max(0, e.legs + sitInRate(relativePower, endurance, draft) * dt)),
    attackTimeLeft,
    stack: attackTimeLeft > 0 ? e.stack : 0,
  };
}
