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
export const DISTANT_AT = 200;

export function chooseCrowd(lod: PersonLod, distance: number): Mesh {
  lod.isFar = nextFar(lod.isFar, distance, lod.nearAt);
  if (lod.distant) {
    lod.isDistant = nextFar(lod.isDistant ?? false, distance, DISTANT_AT);
    if (lod.isDistant) return lod.distant;
  }
  // A crowd whose near model is not baked yet shows the far one, never nothing.
  return lod.isFar || !lod.ready ? lod.far : lod.near;
}
