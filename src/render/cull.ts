import { InstancedMesh, type Mesh, type BufferGeometry, type Vector3 } from 'three';

/** Instanced cells must use their aggregate bound, never their shared model at the origin. */
export function cullingSphere(mesh: Mesh) {
  const owner = mesh instanceof InstancedMesh ? mesh : mesh.geometry;
  if (!owner.boundingSphere) owner.computeBoundingSphere();
  return owner.boundingSphere;
}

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
 * Is a sphere wholly farther from the eye than `reach`? Plain distance, in any direction: for what is too small
 * to see past a certain range (a tuft of grass), not for what the fog hides.
 */
export function beyondReach(eye: Vector3, centre: Vector3, radius: number, reach: number): boolean {
  return eye.distanceTo(centre) - radius > reach;
}

/**
 * Has this geometry nothing to draw? The renderer still spends a draw call on a visible mesh with no
 * vertices, and culls it by a sphere at the origin of the world: where the lap starts, so on a circuit
 * every such mesh is "in view" all the way down the road into town. One that will never be filled
 * is hidden for good.
 */
export function drawsNothing(geometry: BufferGeometry): boolean {
  const position = geometry.getAttribute('position');
  return !position || position.count === 0;
}

/** How far behind the start line the first frame's camera can still see, metres. */
const BEHIND_START = 30;

/**
 * Could the first frame show a thing at (x, z)? It is taken from behind the riders on the start line,
 * looking down the road: what stands within `reach` of the line and not behind it. On a circuit the
 * end of the lap (the road in from the finish) stands just behind the line; it is made after the first
 * frame, like the rest of the lap.
 */
export function seenFromStart(
  start: { readonly x: number; readonly z: number; readonly heading: number },
  x: number,
  z: number,
  reach: number,
): boolean {
  const [dx, dz] = [x - start.x, z - start.z];
  const ahead = dx * Math.sin(start.heading) - dz * Math.cos(start.heading);
  return ahead > -BEHIND_START && Math.hypot(dx, dz) < reach;
}
