import { TUNING, type ProgressTuning } from './tuning';

export interface CutState {
  /** Seconds saved by cutting so far (spent budget). */
  readonly saved: number;
  /** Consecutive seconds ridden legally; refills the budget at cutRearmTime. */
  readonly legalTime: number;
}

export const newCutState = (): CutState => ({ saved: 0, legalTime: 0 });

/**
 * Centerline progress for one step. Riding off the centerline changes the path
 * length per metre of centerline: inside a bend (d opposite the turn) the
 * denominator drops below 1 and you gain, clamped to a 25% gain / 20% loss.
 */
export function centerlineProgress(
  speed: number,
  dt: number,
  curvature: number,
  d: number,
  t: ProgressTuning = TUNING.progress,
): number {
  const k = Math.min(t.maxDenominator, Math.max(t.minDenominator, 1 - curvature * d));
  return (speed * dt) / k;
}

/**
 * One step of progress with the corner-cut rule. Legal riding (d >= overLineD)
 * uses centerlineProgress and refills the budget after cutRearmTime. Over the
 * line, the rider gets a boosted cut (curvature x shortcutGain) only while the
 * saved-time budget lasts; never less than the legal line at overLineD, and never
 * more once the budget is spent. Callers must use a fixed timestep; speed <= 0 or
 * non-finite dt yields ds 0 and unchanged state.
 */
export function stepProgress(
  cut: CutState,
  input: {
    readonly speed: number;
    readonly dt: number;
    readonly curvature: number;
    readonly d: number;
  },
  t: ProgressTuning = TUNING.progress,
  overLineD: number = TUNING.centerline.overLineD,
): { ds: number; cut: CutState } {
  const { speed, dt, curvature, d } = input;
  if (!(speed > 0) || !Number.isFinite(speed) || !Number.isFinite(dt) || dt <= 0) {
    return { ds: 0, cut };
  }
  if (d >= overLineD) {
    const legalTime = cut.legalTime + dt;
    const saved = legalTime >= t.cutRearmTime - 1e-9 ? 0 : cut.saved;
    return { ds: centerlineProgress(speed, dt, curvature, d, t), cut: { saved, legalTime } };
  }
  const legalDs = centerlineProgress(speed, dt, curvature, overLineD, t);
  const cutDs = centerlineProgress(speed, dt, curvature * t.shortcutGain, d, t);
  const budget = t.maxCutSaving - cut.saved;
  if (cutDs <= legalDs || budget <= 0)
    return { ds: legalDs, cut: { saved: cut.saved, legalTime: 0 } };
  const gained = Math.min((cutDs - legalDs) / speed, budget);
  return {
    ds: legalDs + gained * speed,
    cut: { saved: cut.saved + gained, legalTime: 0 },
  };
}
