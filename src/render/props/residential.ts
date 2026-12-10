import type { FrontageClass } from '../../courseSheet/character';
import type { PropSpec } from './propHarness';
import { gable, panel, type PropBuilder, slab, tube } from './propKit';
import { PROP } from './propPalette';
import { parkedCar } from './fieldProps';

/** Simplified measured box; footprint dimensions include the roof (no unreserved overhang).
 * A porch stays inside that footprint. Unknown height uses a documented 3 m wall.
 */
export function frontageBuilding(
  b: PropBuilder,
  width = 12,
  depth = 8,
  height = 3,
  home = true,
  porch = false,
  frontage?: FrontageClass,
): void {
  const x = width / 2,
    z = depth / 2;
  const retail = frontage === 'main-street/retail';
  const wall = home ? PROP.barnWhite : retail ? PROP.brick : PROP.tan;
  const recessed = porch && width >= 6 && depth >= 4;
  slab(b, [-x, 0, -z], [x, height, recessed ? z - 1.5 : z], wall, true);
  if (recessed)
    for (const [a, c] of [
      [-x, -2],
      [2, x],
    ] as const)
      slab(b, [a, 0, z - 1.5], [c, height, z], wall, true);
  if (home)
    gable(
      b,
      [-x, height, -z],
      [x, height, z],
      height + Math.min(width * 0.18, 2),
      PROP.roofGray,
      PROP.barnWhite,
      0,
    );
  else slab(b, [-x, height, -z], [x, height + 0.2, z], PROP.roofGray, true);
  panel(
    b,
    'front',
    -Math.min(0.5, x / 3),
    Math.min(0.5, x / 3),
    0,
    Math.min(2.1, height),
    (recessed ? z - 1.5 : z) + 0.01,
    PROP.door,
  );
  for (const side of [-1, 1]) {
    const u = side * x * 0.62,
      w = Math.min(0.6, width / 9);
    panel(b, 'front', u - w, u + w, height * 0.4, height * 0.8, z + 0.01, PROP.glass);
  }
  if (retail) {
    slab(
      b,
      [-x, height * 0.72, z - Math.min(0.6, depth / 3)],
      [x, height * 0.78, z],
      PROP.awningGreen,
      true,
    );
    for (const side of [-1, 1])
      panel(
        b,
        'front',
        side < 0 ? -x * 0.9 : x * 0.2,
        side < 0 ? -x * 0.2 : x * 0.9,
        0.4,
        height * 0.65,
        z + 0.015,
        PROP.glass,
      );
  }
  if (porch && width >= 6 && depth >= 4) {
    // Recessed porch under a roof extension inside the surveyed box.
    slab(b, [-2, 0, z - 1.5], [2, 0.2, z], PROP.postWeathered, true);
    slab(b, [-2, 2.3, z - 1.5], [2, 2.45, z], PROP.roofGray, true);
    for (const a of [-1.85, 1.85]) tube(b, [a, 0.2, z - 0.1], [a, 2.3, z - 0.1], 0.07, PROP.trim);
  }
}
export function residentialYard(b: PropBuilder): void {
  slab(b, [-8, 0, -0.5], [8, 0.04, 0.5], 0x789650, true);
  slab(b, [4, 0.04, -0.5], [7, 0.07, 0.5], PROP.concrete, true);
  slab(b, [-0.6, 0.04, -0.5], [0.6, 0.07, 0.5], PROP.concrete, true);
  for (const [a, c] of [
    [-8, -0.9],
    [0.9, 3.7],
  ] as const)
    slab(b, [a, 0.04, 0.35], [c, 0.85, 0.5], PROP.leaf, true);
  tube(b, [2.7, 0, 0.1], [2.7, 1.05, 0.1], 0.06, PROP.postWood);
  slab(b, [2.45, 1.05, -0.15], [2.95, 1.35, 0.35], PROP.steelGray, true);
}
export function streetTree(b: PropBuilder): void {
  slab(b, [-1, 0, -1], [1, 0.04, 1], 0x789650, true);
  tube(b, [0, 0, 0], [0, 2.3, 0], 0.14, PROP.woodDark);
  b.cone([0, 2, 0], 1, 0.55, 1.8, 7, PROP.leaf);
}
export function parkLawn(b: PropBuilder): void {
  slab(b, [-10, 0, -9], [10, 0.04, 9], 0x789650, true);
  for (const x of [-9, 9]) b.at([x, 0.04, -7], 0, () => streetTree(b));
  // Generic playing-field markings and a low fence, not a claimed surveyed facility.
  for (const x of [-5, 5]) slab(b, [x, 0.04, -5], [x + 0.08, 0.06, 4], PROP.signWhite, true);
  for (const z of [-5, 4]) slab(b, [-5, 0.04, z], [5, 0.06, z + 0.08], PROP.signWhite, true);
  for (const x of [-8, -4, 0, 4, 8]) tube(b, [x, 0, -8.5], [x, 1.1, -8.5], 0.05, PROP.postWood);
  for (const y of [0.45, 0.9])
    slab(b, [-9, y, -8.55], [9, y + 0.08, -8.45], PROP.postWeathered, true);
}
export const residentialProps: PropSpec[] = [
  {
    id: 'residentialHouse',
    family: 'town',
    budget: 100,
    size: [12, 5, 8.01],
    build: (b) => frontageBuilding(b),
  },
  {
    id: 'residentialPorch',
    family: 'town',
    budget: 150,
    size: [12, 5, 8.01],
    build: (b) => frontageBuilding(b, 12, 8, 3, true, true),
  },
  {
    id: 'mappedBuilding',
    family: 'town',
    budget: 100,
    size: [12, 3.2, 8.01],
    build: (b) => frontageBuilding(b, 12, 8, 3, false),
  },
  {
    id: 'residentialYard',
    family: 'town',
    budget: 100,
    size: [16, 1.35, 1],
    build: residentialYard,
  },
  {
    id: 'residentialDrive',
    family: 'town',
    budget: 12,
    size: [3, 0.04, 4.2],
    build: (b) => slab(b, [-1.5, 0, -2.1], [1.5, 0.04, 2.1], PROP.concrete, true),
  },
  { id: 'streetTree', family: 'nature', budget: 50, size: [2, 3.8, 2], build: streetTree },
  {
    id: 'curbCar',
    family: 'town',
    budget: 90,
    size: [2.04, 1.5, 4.4],
    build: (b) => parkedCar(b, 2),
  },
  { id: 'parkLawn', family: 'town', budget: 240, size: [20, 3.84, 18], build: parkLawn },
];
