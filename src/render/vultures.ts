import { PROP_LIBRARY } from './props/index';
import type { PropBuilder } from './props/propKit';
import type { Placement } from './roadside';

/** How fast the ring turns, radians a second: a slow lazy circle. */
export const VULTURE_SPIN = 0.22;

export interface VultureItem {
  /** Where the bird is from the ring's centre. */
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  /** Turns its nose (+z) along the circle, in the sense the ring turns. */
  readonly yaw: number;
}

export interface VultureRing {
  readonly centre: readonly [number, number, number];
  readonly items: readonly VultureItem[];
}

/**
 * The placed vultures as one ring: their middle is the ring's centre and each bird is where it
 * was placed round it, nose along the circle. Turning the whole ring about its centre (the scene
 * does, from the frame clock) is the circling.
 */
export function vultureRing(placements: readonly Placement[]): VultureRing {
  const n = Math.max(1, placements.length);
  const centre: [number, number, number] = [
    placements.reduce((t, p) => t + p.x, 0) / n,
    placements.reduce((t, p) => t + p.y, 0) / n,
    placements.reduce((t, p) => t + p.z, 0) / n,
  ];
  return {
    centre,
    items: placements.map((p) => {
      const dx = p.x - centre[0];
      const dz = p.z - centre[2];
      // Rotation about +y by `a` moves (x, z) toward (z, -x): the nose follows that.
      return { dx, dy: p.y - centre[1], dz, yaw: Math.atan2(dz, -dx) };
    }),
  };
}

/** Draws the ring's birds round the origin (the mesh sits at the ring's centre). */
export function addVultureRing(b: PropBuilder, ring: VultureRing): void {
  const spec = PROP_LIBRARY.find((p) => p.id === 'vulture');
  if (!spec) throw new RangeError('no vulture in the library');
  for (const it of ring.items) b.at([it.dx, it.dy, it.dz], it.yaw, () => spec.build(b));
}
