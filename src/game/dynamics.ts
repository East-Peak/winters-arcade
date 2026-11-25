import { GAME } from './config';

type Dynamics = { readonly [K in keyof typeof GAME.dynamics]: number };

/**
 * Longitudinal acceleration of a rider, m/s². Power pushes, drag (cut by the draft),
 * gravity along the slope and rolling resistance pull. One equation gives the whole
 * speed profile: slow on the climb, quick on the flat, flying on the descent.
 */
export function acceleration(
  v: number,
  grade: number,
  powerScale: number,
  draft: number,
  t: Dynamics = GAME.dynamics,
): number {
  const drive = (t.power * powerScale) / Math.max(v, t.powerFloorSpeed);
  const aero = t.drag * (1 - draft) * v * v;
  const slope = (t.gravity * grade) / Math.hypot(1, grade);
  return drive - aero - slope - t.rolling;
}

/**
 * Lateral drift from cornering, m/s (positive = toward the right edge). Curvature is
 * positive on right-hand bends, and a bend throws you to its outside.
 */
export function cornerDrift(
  v: number,
  curvature: number,
  gain: number = GAME.steering.cornerDrift,
): number {
  return -curvature * v * v * gain;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
