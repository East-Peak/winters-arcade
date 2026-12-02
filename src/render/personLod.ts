import type { Mesh, Vector3 } from 'three';

/** Past this far from the camera a crowd (and the trees, which share the tile mesh) is drawn with the far version of the person, metres. */
export const FAR_PERSON_AT = 70;
/** The band either side of it in which a crowd keeps what it has: it does not flip-flop. */
export const FAR_PERSON_HYSTERESIS = 10;

/**
 * Whether a crowd at `distance` is drawn as far people: far once it is more than the far distance and
 * half the band past it, near again once it is that much inside; in between it keeps what it was.
 */
export function nextFar(wasFar: boolean, distance: number): boolean {
  const half = FAR_PERSON_HYSTERESIS / 2;
  if (distance > FAR_PERSON_AT + half) return true;
  if (distance < FAR_PERSON_AT - half) return false;
  return wasFar;
}

/** One tile's crowd, in its two versions: the scene shows the one the distance says. */
export interface PersonLod {
  readonly near: Mesh;
  readonly far: Mesh;
  readonly centre: Vector3;
  readonly radius: number;
  isFar: boolean;
  /** The near model has been baked (until then the far one stays on screen). */
  ready: boolean;
  /** How far the crowd's tile reaches from its centre: the distance is taken to its nearest edge, not its middle. */
  edge?: number;
}

/** Settles which version the crowd shows at `distance` (the scene hides the other) and says which. */
export function chooseCrowd(lod: PersonLod, distance: number): Mesh {
  lod.isFar = nextFar(lod.isFar, distance);
  // A crowd whose near model is not baked yet shows the far one, never nothing.
  return lod.isFar || !lod.ready ? lod.far : lod.near;
}
