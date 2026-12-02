import type { BufferGeometry, Mesh, Vector3 } from 'three';

/** Past this far from the camera a crowd (and the trees, which share the tile mesh) is drawn with the far version of the person, metres. */
export const FAR_PERSON_AT = 70;
/** The band either side of it in which a crowd keeps what it has: it does not flip-flop. */
export const FAR_PERSON_HYSTERESIS = 10;

/**
 * Whether a crowd at `distance` is drawn as far people: far once it is more than the far distance and
 * half the band past it, near again once it is that much inside; in between it keeps what it was.
 */
export function nextFar(wasFar: boolean, distance: number, at: number = FAR_PERSON_AT): boolean {
  const half = FAR_PERSON_HYSTERESIS / 2;
  if (distance > at + half) return true;
  if (distance < at - half) return false;
  return wasFar;
}

/** Where a set of figures stands: the middle of their positions (height included), and how far the farthest reaches. */
export interface CrowdBounds {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The sphere that holds every figure and its own size (`margin`). */
  readonly radius: number;
  /** The circle on the ground that holds them: the distance to a crowd is taken to its edge. */
  readonly edge: number;
}

export function crowdBounds(
  figures: readonly { matrix: { elements: ArrayLike<number> } }[],
  margin: number,
): CrowdBounds {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const f of figures) {
    for (let k = 0; k < 3; k++) {
      const v = f.matrix.elements[12 + k]!;
      lo[k] = Math.min(lo[k]!, v);
      hi[k] = Math.max(hi[k]!, v);
    }
  }
  const [dx, dy, dz] = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
  return {
    x: (lo[0]! + hi[0]!) / 2,
    y: (lo[1]! + hi[1]!) / 2,
    z: (lo[2]! + hi[2]!) / 2,
    radius: Math.hypot(dx, dy, dz) / 2 + margin,
    edge: Math.hypot(dx, dz) / 2 + margin,
  };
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
  /** The cheapest version, for the far distance (a tile of trees as a few blobs each), if the tile has one. */
  distant?: Mesh | undefined;
  isDistant?: boolean;
  /** Where this crowd goes far (a dense tile goes far sooner); the default is `FAR_PERSON_AT`. */
  nearAt?: number;
  /** Triangles of each tag in the near and far versions, once each is baked. */
  counts?: {
    near: Record<string, number>;
    far: Record<string, number>;
    distant?: Record<string, number>;
  };
}

/** A tile whose near version is heavier than this many triangles goes far at `DENSE_NEAR_AT` instead. */
export const DENSE_TRIANGLES = 9000;
export const DENSE_NEAR_AT = 45;

/** The triangles of each tag among `figures`, near or far (the figures' own models). */
export function tally(
  figures: readonly {
    tag: string;
    geometry: BufferGeometry;
    far: BufferGeometry | undefined;
    distant: BufferGeometry | undefined;
  }[],
  which: 'near' | 'far' | 'distant',
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of figures) {
    const g =
      which === 'near'
        ? f.geometry
        : which === 'far'
          ? (f.far ?? f.geometry)
          : (f.distant ?? f.far ?? f.geometry);
    out[f.tag] = (out[f.tag] ?? 0) + (g.getIndex()?.count ?? 0) / 3;
  }
  return out;
}

/** Settles which version the crowd shows at `distance` (the scene hides the other) and says which. */
/** Past this far from the camera (to the tile's nearest edge) a tile with a distant version shows it, metres. */
export const DISTANT_AT = 150;

export function chooseCrowd(lod: PersonLod, distance: number): Mesh {
  lod.isFar = nextFar(lod.isFar, distance, lod.nearAt);
  if (lod.distant) {
    lod.isDistant = nextFar(lod.isDistant ?? false, distance, DISTANT_AT);
    if (lod.isDistant) return lod.distant;
  }
  // A crowd whose near model is not baked yet shows the far one, never nothing.
  return lod.isFar || !lod.ready ? lod.far : lod.near;
}
