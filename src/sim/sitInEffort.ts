import type { Effort } from './effort';
import { TUNING } from './tuning';

export type EffortReason = 'draft' | 'coasting' | 'wind';
export interface EffortFlow {
  readonly rate: number;
  readonly reason: EffortReason;
}

/** Actual pedal power / sustainable power. No control-key or shelter bonus.
 * Zero power uses the existing descent recovery; 135% spends the existing push drain.
 * TODO: Play-test these rates; this experiment is not a balance baseline. */
export function sitInRate(relativePower: number, endurance = 1): number {
  const load = Math.max(0, relativePower);
  return load <= 1
    ? (1 - load) * TUNING.effort.recoveryRate
    : (-(load - 1) * TUNING.effort.pushDrain) / (0.35 * endurance);
}

export function tickSitInEffort(
  e: Effort,
  dt: number,
  relativePower: number,
  endurance = 1,
): Effort {
  if (!Number.isFinite(dt) || dt <= 0) return e;
  const left = e.attackTimeLeft - dt;
  const attackTimeLeft = left <= 1e-9 ? 0 : left;
  return {
    ...e,
    legs: Math.min(1, Math.max(0, e.legs + sitInRate(relativePower, endurance) * dt)),
    attackTimeLeft,
    stack: attackTimeLeft > 0 ? e.stack : 0,
  };
}
