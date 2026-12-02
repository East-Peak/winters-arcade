import type { EffortState } from '../game/readout';

/*
 * How hard a rider is working, as an amount from 0 to 1, and what that does to the body: the back
 * comes down and the hips slide forward the harder the push, smoothly, not in three snaps.
 */

/** The torso's pitch the scene gives a rider on the hoods (riderPose's TORSO_PITCH), radians. */
export const SCENE_TORSO_PITCH = -0.95;

/** Back angle above horizontal, degrees, at effort 0 (hoods, cruising), 0.5 (working hard) and 1 (on the rivet). */
const BACK: readonly (readonly [number, number])[] = [
  [0, 35],
  [0.5, 21],
  [1, 15],
];

/** The back's angle above horizontal at an effort, degrees: 35 down to 21 down to 15. */
export function backAngle(effort: number): number {
  const e = Math.min(1, Math.max(0, effort));
  for (let i = 1; i < BACK.length; i++) {
    const [e0, a0] = BACK[i - 1] as readonly [number, number];
    const [e1, a1] = BACK[i] as readonly [number, number];
    if (e <= e1) return a0 + ((a1 - a0) * (e - e0)) / (e1 - e0);
  }
  return (BACK[BACK.length - 1] as readonly [number, number])[1];
}

/** How far the hips slide forward on the saddle at full effort, metres. */
const SLIDE = 0.045;

/** The change from the scene's torso pitch, and the slide of the hips, for an effort. */
export function leanOf(effort: number): { pitch: number; slide: number } {
  const back = (backAngle(effort) * Math.PI) / 180;
  const e = Math.min(1, Math.max(0, effort));
  return { pitch: back - Math.PI / 2 - SCENE_TORSO_PITCH, slide: SLIDE * e };
}

/** What a rider's effort state stands for when nothing finer is known: easy, working, flat out. */
export function exertionOfEffort(effort: EffortState): number {
  return effort === 'rivet' ? 1 : effort === 'working' ? 0.5 : 0;
}

/** Time constants of the lean, seconds: in quickly (95% in about 0.45 s), back out slowly (about 0.8 s). */
export const TAU_UP = 0.15;
export const TAU_DOWN = 0.27;

/** The amount a rider shows after `dt` seconds of aiming for `target`: a first-order ease, quicker in than out. */
export function smoothExertion(current: number, target: number, dt: number): number {
  if (dt <= 0) return current;
  const tau = target > current ? TAU_UP : TAU_DOWN;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}
