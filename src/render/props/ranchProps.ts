import type { Vec3 } from '../meshBuilder';
import type { PropSpec } from './propHarness';
import { CATTLE, type CattleId } from './ranchKit';
import { PROP } from './propPalette';
import { PropBuilder, slab } from './propKit';

/*
 * What a ranch entrance has, as flat library props (drawn at the riders' scale like the signs): a cattle guard,
 * a water trough, a round stock tank, and the cheap stand-ins of the three cows (the cows themselves are smooth,
 * see ranchKit.ts). Facing +z; a cattle guard's bars run across x.
 */

const COAT: Readonly<Record<CattleId, number>> = {
  'cattle:angus': 0x2a2523,
  'cattle:red': 0x7b3d24,
  'cattle:hereford': 0x9a4a26,
};

/** A cow as boxes: a barrel, a head, four legs. The library's cheap model; the world draws the smooth one. */
export function cattleBlock(b: PropBuilder, id: CattleId): void {
  const c = COAT[id];
  slab(b, [-0.4, 0.55, -0.7], [0.4, 1.4, 0.6], c, true);
  slab(b, [-0.2, 0.85, 0.6], [0.2, 1.2, 1.35], id === 'cattle:hereford' ? 0xece4d2 : c, true);
  for (const x of [-0.3, 0.3])
    for (const z of [-0.55, 0.4])
      slab(b, [x - 0.07, 0, z - 0.07], [x + 0.07, 0.6, z + 0.07], c, true);
}

/**
 * A cattle guard: a shallow concrete pit across the drive with steel rails over it, 2.4 m wide across x and
 * 1.6 m along z, set flush with the gravel.
 */
export function cattleGuard(b: PropBuilder): void {
  const [w, d] = [1.2, 0.8];
  // The pit's concrete lips, either side of the rails, and the dark opening between.
  slab(b, [-w - 0.25, 0, -d - 0.12], [w + 0.25, 0.05, -d], PROP.concrete, true);
  slab(b, [-w - 0.25, 0, d], [w + 0.25, 0.05, d + 0.12], PROP.concrete, true);
  slab(b, [-w, 0.0, -d], [w, 0.012, d], 0x2b2825, true);
  // Rails along x: round pipes laid side by side across the opening, with their ends on the lips.
  for (let z = -d + 0.1; z < d; z += 0.2)
    slab(b, [-w - 0.1, 0.035, z - 0.045], [w + 0.1, 0.095, z + 0.045], PROP.steelDark, true);
  // A flat bar at each end ties the rails.
  for (const x of [-w, w])
    slab(b, [x - 0.04, 0.095, -d], [x + 0.04, 0.12, d], PROP.galvanized, true);
}

/** A long galvanized water trough on two sleds, with the water in it, 2.4 m. */
export function waterTrough(b: PropBuilder): void {
  const [hx, hz] = [0.3, 1.2];
  const rim = 0.55;
  slab(b, [-hx, 0.04, -hz], [hx, rim, -hz + 0.05], PROP.galvanized, true);
  slab(b, [-hx, 0.04, hz - 0.05], [hx, rim, hz], PROP.galvanized, true);
  slab(b, [-hx, 0.04, -hz], [-hx + 0.05, rim, hz], PROP.galvanized, true);
  slab(b, [hx - 0.05, 0.04, -hz], [hx, rim, hz], PROP.galvanized, true);
  slab(b, [-hx + 0.05, 0.04, -hz + 0.05], [hx - 0.05, 0.4, hz - 0.05], 0x51736f, true);
  for (const z of [-0.8, 0.8])
    slab(b, [-hx - 0.05, 0, z - 0.06], [hx + 0.05, 0.05, z + 0.06], PROP.woodDark, true);
}

/** A round steel stock tank, 3 m across and 0.9 m high, rust at its foot, water in it, a pipe and a float at the rim. */
export function stockTank(b: PropBuilder): void {
  const [r, h, sides] = [1.5, 0.9, 16];
  const ring = (k: number): Vec3 => [
    Math.cos((k / sides) * Math.PI * 2) * r,
    0,
    Math.sin((k / sides) * Math.PI * 2) * r,
  ];
  for (let k = 0; k < sides; k++) {
    const [a, c] = [ring(k), ring(k + 1)];
    const color = k % 2 === 0 ? PROP.galvanized : 0xa5aaa6;
    b.quad([c[0], 0, c[2]], [a[0], 0, a[2]], [a[0], h, a[2]], [c[0], h, c[2]], color);
    // The inside wall, and the water.
    b.quad(
      [a[0] * 0.97, 0, a[2] * 0.97],
      [c[0] * 0.97, 0, c[2] * 0.97],
      [c[0] * 0.97, h, c[2] * 0.97],
      [a[0] * 0.97, h, a[2] * 0.97],
      PROP.steelDark,
    );
    const water = h - 0.18;
    b.quad(
      [c[0] * 0.97, water, c[2] * 0.97],
      [a[0] * 0.97, water, a[2] * 0.97],
      [0, water, 0],
      [0, water, 0],
      0x51736f,
    );
    b.quad(
      [c[0], h, c[2]],
      [a[0], h, a[2]],
      [a[0] * 0.97, h, a[2] * 0.97],
      [c[0] * 0.97, h, c[2] * 0.97],
      PROP.steelDark,
    );
    b.quad([c[0], 0, c[2]], [c[0] * 1.0, 0.1, c[2]], [a[0], 0.1, a[2]], [a[0], 0, a[2]], 0x8a4a2c);
  }
  slab(b, [r - 0.1, 0.0, -0.05], [r + 0.9, 0.06, 0.05], PROP.steelDark, true);
  slab(b, [r + 0.8, 0.0, -0.05], [r + 0.9, 0.7, 0.05], PROP.steelDark, true);
}

const family = 'farm';
export const ranchProps: PropSpec[] = [
  ...CATTLE.map((id): PropSpec => ({
    id,
    family,
    budget: 120,
    size: [0.9, 1.4, 1.4],
    build: (b) => cattleBlock(b, id),
  })),
  { id: 'cattleGuard', family, budget: 140, size: [2.9, 0.12, 1.8], build: cattleGuard },
  { id: 'waterTrough', family, budget: 90, size: [0.7, 0.55, 2.5], build: waterTrough },
  { id: 'stockTank', family, budget: 160, size: [4.8, 0.9, 3.1], build: stockTank },
];
