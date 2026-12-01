import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { gable, panel, PropBuilder, slab, tint, tube } from './propKit';

/** The homes of the country road: a low house, a shed, a yard oak, a vineyard block. Origin at the footprint's center, front +z. */

/** A single-story ranch house, 12 m by 8 m, a gable roof to about 4.6 m, a porch and a chimney. */
export function ruralHouse(b: PropBuilder): void {
  slab(b, [-6, 0, -4], [6, 2.8, 4], PROP.barnWhite, true);
  gable(b, [-6, 2.8, -4], [6, 2.8, 4], 4.6, PROP.roofGray, PROP.barnWhite, 0.4);
  slab(b, [-3.8, 3.4, -2.6], [-3.1, 5.2, -1.9], PROP.brick, true);
  // a front porch: a deck and a flat roof on two posts
  slab(b, [-1.8, 0, 4], [2.2, 0.3, 5.6], PROP.postWeathered, true);
  slab(b, [-2.0, 2.5, 4], [2.4, 2.65, 5.8], PROP.roofGray, true);
  for (const x of [-1.8, 2.2]) tube(b, [x, 0.3, 5.5], [x, 2.5, 5.5], 0.08, PROP.trim);
  panel(b, 'front', 0, 1, 0.3, 2.3, 4.02, PROP.door);
  for (const u of [-4.2, -2.2, 3.4, 5.0])
    panel(b, 'front', u - 0.55, u + 0.55, 1.0, 2.1, 4.02, PROP.glass);
  for (const z of [-1.8, 1.4]) {
    panel(b, 'right', z - 0.5, z + 0.5, 1.0, 2.1, 6.02, PROP.glass);
    panel(b, 'left', z - 0.5, z + 0.5, 1.0, 2.1, -6.02, PROP.glass);
  }
}

/** A small board-and-batten shed, 4 m by 3 m, a lean roof. */
export function shed(b: PropBuilder): void {
  slab(b, [-2, 0, -1.5], [2, 2.4, 1.5], PROP.postWeathered, true);
  slab(b, [-2.3, 2.4, -1.8], [2.3, 2.7, 1.8], PROP.roofRust, true);
  panel(b, 'front', -0.6, 0.6, 0, 1.9, 1.52, PROP.door);
  for (const x of [-2, 2]) slab(b, [x - 0.08, 0, -1.58], [x + 0.08, 2.4, -1.5], PROP.trim, true);
}

/** A broad valley oak: a short trunk and three overlapping crowns, 8 m across and 7 m tall. */
export function yardTree(b: PropBuilder): void {
  tube(b, [0, 0, 0], [0, 3.2, 0], 0.3, PROP.woodDark);
  const leaf = [PROP.leaf, tint(PROP.leaf, 0.85), tint(PROP.leaf, 1.1)];
  [
    [0, 5.0, 0, 3.6, 2.2],
    [-1.9, 4.4, 0.6, 2.4, 1.8],
    [1.9, 4.6, -0.5, 2.4, 1.8],
  ].forEach(([x, y, z, r, h], i) => {
    b.cone(
      [x as number, (y as number) - (h as number) * 0.5, z as number],
      r as number,
      (r as number) * 0.35,
      h as number,
      6,
      leaf[i] as number,
    );
  });
}

/** A vineyard block, 30 m by 30 m: eight low trellis rows (a green canopy 1.5 m high on posts) 4 m apart. */
export function vineyardBlock(b: PropBuilder): void {
  for (let i = 0; i < 8; i++) {
    const x = -14 + i * 4;
    slab(b, [x - 0.4, 0.5, -15], [x + 0.4, 1.5, 15], PROP.leaf, true);
    for (const z of [-15, 0, 15])
      slab(b, [x - 0.08, 0, z - 0.08], [x + 0.08, 1.6, z + 0.08], PROP.postWeathered, true);
  }
}

const family = 'farm building';
export const ruralHomeProps: PropSpec[] = [
  { id: 'ruralHouse', family, budget: 130, size: [12.8, 5.2, 10.2], build: ruralHouse },
  { id: 'shed', family, budget: 50, size: [4.6, 2.7, 3.6], build: shed },
  { id: 'yardTree', family, budget: 70, size: [8.6, 6.1, 6.24], build: yardTree },
  { id: 'vineyardBlock', family, budget: 330, size: [28.8, 1.6, 30.16], build: vineyardBlock },
];
