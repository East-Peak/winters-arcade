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
  variant?: number,
): void {
  const x = width / 2,
    z = depth / 2;
  const retail = frontage === 'main-street/retail';
  const walls = [0xf0e3c3, 0x96aa8b, 0xaac5d6, 0xf5f3e9, 0xc88366, 0x9fa3a4];
  const roofs = [0x514c48, 0x7b493b, 0x59616a, 0x77735e];
  const wall = home
    ? variant === undefined
      ? PROP.barnWhite
      : walls[variant % 6]!
    : retail
      ? PROP.brick
      : PROP.tan;
  const roof = home && variant !== undefined ? roofs[Math.floor(variant / 6) % 4]! : PROP.roofGray;
  const plan = variant === undefined ? -1 : Math.floor(variant / 6) % 4;
  // L-plan: two gabled wings remain inside the reserved box, with a recessed front door.
  if (home && plan === 2 && width >= 6 && depth >= 4) {
    for (const [a, c, back, front] of [
      [-x, 0, -z, z],
      [0, x, -z, 0],
    ]) {
      slab(b, [a!, 0, back!], [c!, height, front!], wall, true);
      gable(b, [a!, height, back!], [c!, height, front!], height + 1.2, roof, wall, 0);
      panel(b, 'front', a! + 0.5, c! - 0.5, 1, 2, front! + 0.01, PROP.glass);
    }
    panel(b, 'front', 0.2, 1.2, 0, 2.1, 0.01, PROP.door);
    return;
  }
  porch ||= home && plan === 1;
  const recessed = porch && width >= 6 && depth >= 4;
  slab(b, [-x, 0, -z], [x, height, recessed ? z - 1.5 : z], wall, true);
  if (recessed)
    for (const [a, c] of [
      [-x, -2],
      [2, x],
    ] as const)
      slab(b, [a, 0, z - 1.5], [c, height, z], wall, true);
  if (home)
    gable(b, [-x, height, -z], [x, height, z], height + Math.min(width * 0.18, 2), roof, wall, 0);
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
  if (frontage === 'commercial/office-park') {
    // Continuous glazing reads at race-camera distance; the entrance breaks the lower band.
    for (const y of height >= 7 ? [2, 5.5] : [2]) {
      for (const [a, c] of [
        [-x + 0.8, -1.2],
        [1.2, x - 0.8],
      ])
        panel(b, 'front', a!, c!, y, y + 1.4, z + 0.01, PROP.glass);
      panel(b, 'back', -x + 0.8, x - 0.8, y, y + 1.4, -z - 0.01, PROP.glass);
      panel(b, 'left', -z + 0.8, z - 0.8, y, y + 1.4, -x - 0.01, PROP.glass);
      panel(b, 'right', -z + 0.8, z - 0.8, y, y + 1.4, x + 0.01, PROP.glass);
    }
  }
  for (const side of frontage === 'commercial/office-park' ? [] : [-1, 1]) {
    const u = side * x * 0.62,
      w = Math.min(0.6, width / 9);
    panel(b, 'front', u - w, u + w, height * 0.4, height * 0.8, z + 0.01, PROP.glass);
  }
  if (home && plan === 3) {
    // Integrated garage door, no extra unreserved wing.
    panel(b, 'front', -x + 0.3, -0.8, 0.1, Math.min(2.4, height), z + 0.015, PROP.trim);
  }
  if (home && height >= 5) {
    for (const side of [-1, 1])
      panel(b, 'front', side * x * 0.6 - 0.5, side * x * 0.6 + 0.5, 3.8, 5, z + 0.015, PROP.glass);
  }
  if (frontage === 'industrial/warehouse') {
    panel(b, 'front', -x * 0.7, x * 0.7, 0.1, height * 0.85, z + 0.015, PROP.steelGray);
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
/** A bounded lawn/path kit; playing markings belong only to mapped pitches. */
export function parkLawn(b: PropBuilder): void {
  slab(b, [-10, 0, -9], [10, 0.04, 9], 0x789650, true);
  slab(b, [-10, 0.04, 0], [10, 0.06, 1.6], PROP.concrete, true);
  for (const x of [-6, 6]) {
    tube(b, [x, 0.04, -5], [x, 4, -5], 0.3, PROP.woodDark);
    b.cone([x, 3.5, -5], 3, 2.5, 3, 8, PROP.leaf);
    b.cone([x, 6.5, -5], 2.5, 0.8, 2, 8, PROP.leaf);
  }
}
/** Simplified mapped facility envelope, oriented and reserved like a mapped building. */
export function parkFacility(b: PropBuilder, width: number, depth: number, pond: boolean): void {
  const x = width / 2,
    z = depth / 2;
  slab(b, [-x, 0, -z], [x, 0.04, z], pond ? 0x568e9b : 0x789650, true);
  if (!pond && width > 2 && depth > 2) {
    for (const a of [-x + 0.5, x - 0.58])
      slab(b, [a, 0.04, -z + 0.5], [a + 0.08, 0.06, z - 0.5], PROP.signWhite, true);
    for (const c of [-z + 0.5, z - 0.58])
      slab(b, [-x + 0.5, 0.04, c], [x - 0.5, 0.06, c + 0.08], PROP.signWhite, true);
  }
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
  { id: 'parkLawn', family: 'town', budget: 240, size: [20, 8.5, 18], build: parkLawn },
];
