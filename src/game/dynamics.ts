import { GAME } from './config';

type Dynamics = { readonly [K in keyof typeof GAME.dynamics]: number };
type Steering = { readonly [K in keyof typeof GAME.steering]: number };

/**
 * Longitudinal acceleration of a rider, m/s². Power pushes, drag (cut by the draft),
 * gravity along the slope and rolling resistance pull. One equation gives the whole
 * speed profile: slow on the climb, quick on the flat, flying on the descent.
 *
 * Drag is on the speed through the air: road speed plus `headwind` (negative: a tailwind), never
 * below nothing. With no headwind the numbers are exactly what they always were.
 */
export function acceleration(
  v: number,
  grade: number,
  powerScale: number,
  draft: number,
  t: Dynamics = GAME.dynamics,
  headwind = 0,
): number {
  const air = Math.max(v + headwind, 0);
  const drive = (t.power * powerScale) / Math.max(v, t.powerFloorSpeed);
  const aero = t.drag * (1 - draft) * air * air;
  const slope = (t.gravity * grade) / Math.hypot(1, grade);
  return drive - aero - slope - t.rolling;
}

/**
 * Lateral drift from cornering, m/s (positive = toward the right edge). Curvature is
 * positive on right-hand bends, and a bend throws you to its outside. It only bites at
 * descending speed: on the climb the bike goes where it is pointed, on the fast
 * right-hander it carries you toward the yellow line unless you hold your lane.
 */
export function cornerDrift(v: number, curvature: number, t: Steering = GAME.steering): number {
  const fade = clamp((v - t.driftFromSpeed) / (t.driftFullSpeed - t.driftFromSpeed), 0, 1);
  return -curvature * v * v * t.cornerDrift * fade * fade * (3 - 2 * fade);
}

/** The steer input (−1…1) that exactly cancels the corner's drift: what a rider holding a lane applies. */
export function holdLaneSteer(v: number, curvature: number, t: Steering = GAME.steering): number {
  return -cornerDrift(v, curvature, t) / t.speed;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
