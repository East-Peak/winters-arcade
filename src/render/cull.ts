import type { BufferGeometry, Vector3 } from 'three';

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

/**
 * Has this geometry nothing to draw? The renderer still spends a draw call on a visible mesh with no
 * vertices, and culls it by a sphere at the origin of the world: where the lap starts, so on a circuit
 * every such mesh is "in view" all the way down the finishing straight. One that will never be filled
 * is hidden for good.
 */
export function drawsNothing(geometry: BufferGeometry): boolean {
  const position = geometry.getAttribute('position');
  return !position || position.count === 0;
}
