import type { Vector3 } from 'three';

/** Where the fog is solid, in metres of camera depth (the scene's `Fog` far plane). */
export const FOG_FAR = 560;

/**
 * Is a sphere wholly in the fog's far side? The fog is a function of depth along the view
 * direction, not of distance on the ground, so this asks how deep the sphere's nearest point is.
 * Only a sphere with no point nearer than `FOG_FAR` is hidden: nothing the fog has not swallowed
 * is ever left out, however wide the view.
 */
export function fogHides(eye: Vector3, forward: Vector3, centre: Vector3, radius: number): boolean {
  const depth =
    (centre.x - eye.x) * forward.x +
    (centre.y - eye.y) * forward.y +
    (centre.z - eye.z) * forward.z;
  return depth - radius > FOG_FAR;
}
