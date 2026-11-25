import { TUNING, type ProgressTuning } from './tuning';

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
