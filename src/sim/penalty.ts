import { TUNING, type PenaltyTuning } from './tuning';

export interface Penalty {
  readonly holdTimeLeft: number;
  readonly penaltySeconds: number;
  readonly busts: number;
  readonly disqualified: boolean;
}

export const newPenalty = (): Penalty => ({
  holdTimeLeft: 0,
  penaltySeconds: 0,
  busts: 0,
  disqualified: false,
});

/** A bust while already held is absorbed (same object back); the 3rd bust disqualifies. */
export function bust(p: Penalty, t: PenaltyTuning = TUNING.penalty): Penalty {
  if (isHeld(p)) return p;
  const busts = p.busts + 1;
  return {
    holdTimeLeft: t.holdTime,
    penaltySeconds: p.penaltySeconds + t.penaltySeconds,
    busts,
    disqualified: p.disqualified || busts >= t.disqualifyAtBusts,
  };
}

/** Callers must use a fixed timestep; non-finite or non-positive dt is ignored. */
export function tickPenalty(p: Penalty, dt: number): Penalty {
  if (!Number.isFinite(dt) || dt <= 0) return p;
  const left = p.holdTimeLeft - dt;
  return { ...p, holdTimeLeft: left <= 1e-9 ? 0 : left };
}

export const isHeld = (p: Penalty): boolean => p.holdTimeLeft > 0;

export function speedCapFactor(p: Penalty, t: PenaltyTuning = TUNING.penalty): number {
  return isHeld(p) ? t.heldSpeedFactor : 1;
}
