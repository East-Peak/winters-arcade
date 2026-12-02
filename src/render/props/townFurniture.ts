/*
 * Where the benches, planters and bike racks stand in front of the town blocks (in each block's own frame:
 * x across, z out toward the road), so the crowd can keep clear of them. townKit.ts builds them at these
 * places; the numbers are shared so the two cannot drift.
 */

/** A rectangle on the ground in a block's frame. */
export interface Rect {
  readonly kind: 'bench' | 'planter' | 'rack';
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

const rect = (kind: Rect['kind'], cx: number, cz: number, hx: number, hz: number): Rect => ({
  kind,
  x0: cx - hx,
  z0: cz - hz,
  x1: cx + hx,
  z1: cz + hz,
});

/** A bench is 1.6 m by 0.45, a planter 0.9 square, a rack with its two bikes 2.4 m by 1.9. */
const BENCH: readonly [number, number] = [0.8, 0.25];
const PLANTER: readonly [number, number] = [0.45, 0.45];
const RACK: readonly [number, number] = [1.2, 0.95];

/** The brick storefront's furniture: the pair of sides swap with the seed. */
export function storefrontSpots(seed: number): {
  bench: [number, number];
  planter: [number, number];
  rack: [number, number];
} {
  const left = seed % 2 === 0 ? 1 : -1;
  const z = 5;
  return {
    bench: [-3.6 * left, z + 1.6],
    planter: [-2.2 * left, z + 1.5],
    rack: [3.6 * left, z + 1.6],
  };
}

export const CORNER_SPOTS = { bench: [-3.5, 6.2], planter: [-1.6, 6.0], rack: [2.4, 6.4] } as const;

export function schoolSpots(seed: number): {
  bench: [number, number];
  planter: [number, number];
  rack: [number, number];
} {
  return { bench: [7.5, 8.4], planter: [9.4, 8.2], rack: [-8, 9 + (seed % 2)] };
}

/** The furniture rectangles of a town block, in its own frame ([] for anything else). */
export function furnitureOf(prop: string, seed: number): Rect[] {
  const spots =
    prop === 'brickStorefront'
      ? storefrontSpots(seed)
      : prop === 'roundedCornerBlock'
        ? CORNER_SPOTS
        : prop === 'schoolBuilding'
          ? schoolSpots(seed)
          : null;
  if (!spots) return [];
  return [
    rect('bench', spots.bench[0], spots.bench[1], ...BENCH),
    rect('planter', spots.planter[0], spots.planter[1], ...PLANTER),
    rect('rack', spots.rack[0], spots.rack[1], ...RACK),
  ];
}

/** How far a point is from a rectangle (0 inside it), both in the same frame. */
export function distanceToRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}

/** A world point in a block's frame: the block stands at (px, pz) turned `yaw` (a +z front turns to (sin yaw, cos yaw)). */
export function inBlockFrame(
  px: number,
  pz: number,
  yaw: number,
  x: number,
  z: number,
): [number, number] {
  const [dx, dz] = [x - px, z - pz];
  return [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
}
