import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { gable, panel, PropBuilder, ribbon, slab, solid, tint, tube } from './propKit';

/** Farm buildings. Origin at the center of the footprint, the front toward +z. No lettering anywhere. */

export type BarnColorway = 'red' | 'white';

/**
 * A corrugated barn, 12 m by 18 m, gable roof to 8.4 m, a big front door and a lean-to on the
 * +x side. The ribs on the long walls stand in for the corrugation.
 */
export function barn(b: PropBuilder, colorway: BarnColorway): void {
  const red = colorway === 'red';
  const wall = red ? PROP.barnRed : PROP.barnWhite;
  const roof = red ? PROP.roofGray : PROP.roofRust;
  const trim = red ? PROP.trim : PROP.barnGray;
  slab(b, [-6, 0, -9], [6, 5, 9], wall, true);
  gable(b, [-6, 5, -9], [6, 5, 9], 8.4, roof, wall, 0.35);
  slab(b, [-0.12, 8.4, -9.35], [0.12, 8.55, 9.35], tint(roof, 0.8), true);
  // front: a sliding door in a trim frame, and the loft hatch in the gable
  panel(b, 'front', -1.9, 1.9, 0, 3.8, 9.02, PROP.door);
  for (const [u0, u1, y0, y1] of [
    [-2.1, -1.9, 0, 4.0],
    [1.9, 2.1, 0, 4.0],
    [-2.1, 2.1, 3.8, 4.0],
  ] as const) {
    panel(b, 'front', u0, u1, y0, y1, 9.03, trim);
  }
  panel(b, 'front', -0.6, 0.6, 5.9, 6.9, 9.37, PROP.door);
  // the white X across the door, corner boards, and a belt course under the eaves
  ribbon(b, [-1.9, 0.05, 9.05], [1.9, 3.75, 9.05], 0.14, trim);
  ribbon(b, [-1.9, 3.75, 9.05], [1.9, 0.05, 9.05], 0.14, trim);
  for (const u of [-6, 5.75]) panel(b, 'front', u, u + 0.25, 0, 5, 9.02, trim);
  panel(b, 'front', -6, 6, 4.75, 5, 9.02, trim);
  // ribs down the long walls
  const rib = tint(wall, 0.82);
  for (let i = 0; i < 6; i++) {
    const z = -7.5 + i * 3;
    panel(b, 'right', z, z + 0.22, 0, 5, 6.02, rib);
    panel(b, 'left', z, z + 0.22, 0, 5, -6.02, rib);
  }
  // lean-to: a roof falling away from the barn on three posts
  const [rx, ry] = [10.6, 2.8];
  solid(
    b,
    [
      [6, 4.15, -7],
      [rx, ry + 0.15, -7],
      [rx, ry, -7],
      [6, 4.0, -7],
      [6, 4.15, 7],
      [rx, ry + 0.15, 7],
      [rx, ry, 7],
      [6, 4.0, 7],
    ],
    [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [3, 2, 6, 7],
      [0, 3, 7, 4],
      [1, 2, 6, 5],
    ],
    roof,
  );
  for (const z of [-6.5, 0, 6.5]) tube(b, [rx - 0.3, 0, z], [rx - 0.3, ry, z], 0.14, PROP.woodDark);
}

/** A corrugated steel grain bin, 9 m across, 6.2 m of wall under a cone roof to 8.4 m. */
export function grainBin(b: PropBuilder): void {
  b.cone([0, 0, 0], 4.5, 4.5, 6.2, 12, PROP.galvanized);
  b.cone([0, 6.2, 0], 4.7, 0, 2.2, 12, PROP.steelGray);
  panel(b, 'front', -0.25, 0.25, 0, 6.2, 4.52, PROP.steelDark);
  panel(b, 'front', -0.25, 0.25, 1.0, 1.9, 4.53, PROP.door);
}

/** A small pump house with a pressure tank beside it: 3 m by 3.6 m, a gable roof to 3.3 m. */
export function pumpHouse(b: PropBuilder): void {
  slab(b, [-1.7, 0, -1.95], [1.7, 0.12, 1.95], PROP.concrete, true);
  slab(b, [-1.5, 0.12, -1.8], [1.5, 2.4, 1.8], PROP.concreteDark, true);
  gable(b, [-1.5, 2.4, -1.8], [1.5, 2.4, 1.8], 3.3, PROP.roofGreen, PROP.concreteDark, 0.25);
  panel(b, 'front', -0.5, 0.5, 0.12, 2.0, 1.82, PROP.door);
  panel(b, 'front', -0.62, -0.5, 0.12, 2.1, 1.83, PROP.trim);
  panel(b, 'front', 0.5, 0.62, 0.12, 2.1, 1.83, PROP.trim);
  panel(b, 'front', -0.62, 0.62, 2.0, 2.1, 1.83, PROP.trim);
  b.cone([2.1, 0, 0.5], 0.35, 0.35, 1.4, 8, PROP.galvanized);
  tube(b, [1.75, 0.9, 0.5], [1.5, 0.9, 0.5], 0.06, PROP.steelDark);
}

/** A tall narrow tank house: two levels, 5 m square below and 3.4 m square above, pyramid roof to 11.2 m. */
export function tankHouse(b: PropBuilder): void {
  const wood = PROP.tan;
  slab(b, [-2.5, 0, -2.5], [2.5, 3.4, 2.5], wood, true);
  b.cone([0, 3.4, 0], 3.54, 2.4, 0.8, 4, PROP.roofGray, Math.PI / 4);
  slab(b, [-1.7, 3.4, -1.7], [1.7, 8.8, 1.7], tint(wood, 1.06), true);
  b.cone([0, 8.8, 0], 2.83, 0, 2.4, 4, PROP.roofGreen, Math.PI / 4);
  // the lower story: a door and a window on the front, a window each side
  panel(b, 'front', -0.5, 0.5, 0, 2.2, 2.52, PROP.door);
  panel(b, 'front', 1.3, 2.0, 1.1, 2.3, 2.52, PROP.glass);
  panel(b, 'right', -0.4, 0.4, 1.1, 2.3, 2.52, PROP.glass);
  panel(b, 'left', -0.4, 0.4, 1.1, 2.3, -2.52, PROP.glass);
  // the upper story: two tall windows and a vent
  for (const u of [-0.8, 0.8]) panel(b, 'front', u - 0.3, u + 0.3, 4.6, 6.2, 1.72, PROP.glass);
  panel(b, 'right', -0.3, 0.3, 4.6, 6.2, 1.72, PROP.glass);
  panel(b, 'left', -0.3, 0.3, 4.6, 6.2, -1.72, PROP.glass);
  panel(b, 'front', -0.25, 0.25, 7.4, 8.2, 1.72, PROP.door);
}

/** A two-story farmhouse with a front porch: 7.2 m wide, 9 m deep behind a 2.6 m porch, ridge at 8.6 m. */
export function farmhouse(b: PropBuilder): void {
  slab(b, [-3.6, 0, -4.5], [3.6, 5.2, 4.5], PROP.tan, true);
  gable(b, [-3.6, 5.2, -4.5], [3.6, 5.2, 4.5], 8.6, PROP.roofRust, PROP.tan, 0.35);
  slab(b, [2.0, 6.0, -1.0], [2.8, 9.4, -0.3], PROP.brick, true);
  // porch: a deck, a shed roof on four posts
  slab(b, [-3.6, 0, 4.5], [3.6, 0.35, 7.1], PROP.postWeathered, true);
  solid(
    b,
    [
      [-3.9, 3.55, 4.5],
      [3.9, 3.55, 4.5],
      [3.9, 3.0, 7.4],
      [-3.9, 3.0, 7.4],
      [-3.9, 3.4, 4.5],
      [3.9, 3.4, 4.5],
      [3.9, 2.85, 7.4],
      [-3.9, 2.85, 7.4],
    ],
    [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [3, 2, 6, 7],
      [0, 3, 7, 4],
      [1, 2, 6, 5],
    ],
    PROP.roofRust,
  );
  for (const x of [-3.4, -1.13, 1.13, 3.4]) tube(b, [x, 0.35, 7.0], [x, 2.9, 7.0], 0.1, PROP.trim);
  panel(b, 'front', -0.5, 0.5, 0.35, 2.4, 4.52, PROP.door);
  for (const u of [-2.4, 2.4]) panel(b, 'front', u - 0.45, u + 0.45, 1.0, 2.3, 4.52, PROP.glass);
  for (const u of [-2.4, 0, 2.4]) panel(b, 'front', u - 0.45, u + 0.45, 3.9, 5.1, 4.52, PROP.glass);
  for (const z of [-2.4, 0.2, 2.8]) {
    panel(b, 'right', z - 0.4, z + 0.4, 1.0, 2.3, 3.62, PROP.glass);
    panel(b, 'left', z - 0.4, z + 0.4, 1.0, 2.3, -3.62, PROP.glass);
    panel(b, 'right', z - 0.4, z + 0.4, 3.9, 5.0, 3.62, PROP.glass);
    panel(b, 'left', z - 0.4, z + 0.4, 3.9, 5.0, -3.62, PROP.glass);
  }
  for (const x of [-2.2, 2.2])
    for (const y of [1, 3.9]) panel(b, 'back', x - 0.45, x + 0.45, y, y + 1.1, -4.52, PROP.glass);
  panel(b, 'back', -0.5, 0.5, 0.2, 2.3, -4.52, PROP.door);
}

/** Shallow wooden bins with separate irregular fruit piles; retained at both LODs. */
export function produceCrates(b: PropBuilder, y = 0.95, near = false): void {
  [PROP.awningRed, PROP.signGreen, PROP.signYellow].forEach((color, i) => {
    const x = -1.3 + i * 1.1;
    if (near) {
      for (const z of [0.5, 0.91])
        slab(b, [x - 0.4, y, z], [x + 0.4, y + 0.17, z + 0.04], PROP.postWood, true);
      for (const dx of [-0.4, 0.36])
        slab(b, [x + dx, y, 0.54], [x + dx + 0.04, y + 0.17, 0.91], PROP.postWood, true);
    } else {
      panel(b, 'front', x - 0.4, x + 0.4, y, y + 0.17, 0.95, PROP.postWood);
      panel(b, 'back', x - 0.4, x + 0.4, y, y + 0.17, 0.5, PROP.postWood);
      panel(b, 'left', 0.5, 0.95, y, y + 0.17, x - 0.4, PROP.postWood);
      panel(b, 'right', 0.5, 0.95, y, y + 0.17, x + 0.4, PROP.postWood);
    }
    for (let k = 0; k < (near ? 8 : 3); k++) {
      const cx = x - 0.24 + (near ? k % 4 : k) * (near ? 0.16 : 0.24);
      const z = 0.63 + (near ? Math.floor(k / 4) : k % 2) * 0.19;
      const y0 = y + 0.2 + ((k + i) % 3) * 0.025;
      const ring = [
        [cx - 0.12, y0, z],
        [cx, y0, z + 0.1],
        [cx + 0.12, y0, z],
        [cx, y0, z - 0.1],
      ] as const;
      for (let j = 0; j < 4; j++) {
        b.tri(ring[j]!, ring[(j + 1) % 4]!, [cx, y0 + 0.1, z], tint(color, 1.08));
        b.tri(ring[(j + 1) % 4]!, ring[j]!, [cx, y0 - 0.1, z], tint(color, 0.9));
      }
    }
  });
}

/** An open-fronted produce stand under a striped awning: 4.2 m wide, 2.7 m at the back of the roof. No sign. */
export function produceStand(b: PropBuilder): void {
  slab(b, [-2, 0, -1.2], [2, 2.2, -1.1], PROP.postWood, true);
  slab(b, [-1.9, 0, 0.5], [1.9, 0.95, 0.95], PROP.postWeathered, true);
  produceCrates(b);
  for (const x of [-1.9, 1.9]) {
    for (const z of [-1.0, 1.4]) tube(b, [x, 0, z], [x, z > 0 ? 2.3 : 2.6, z], 0.07, PROP.woodDark);
  }
  // the awning: four stripes sloping down toward the road, a fringe on its lip, a dark underside
  for (let i = 0; i < 4; i++) {
    const [x0, x1] = [-2.1 + i * 1.05, -2.1 + (i + 1) * 1.05];
    const color = i % 2 === 0 ? PROP.awningRed : PROP.awningCream;
    b.quad([x0, 2.7, -1.5], [x0, 2.3, 1.6], [x1, 2.3, 1.6], [x1, 2.7, -1.5], color);
    b.quad([x0, 2.3, 1.6], [x0, 2.0, 1.6], [x1, 2.0, 1.6], [x1, 2.3, 1.6], color, 0.9);
  }
  b.quad(
    [-2.1, 2.7, -1.5],
    [2.1, 2.7, -1.5],
    [2.1, 2.3, 1.6],
    [-2.1, 2.3, 1.6],
    PROP.woodDark,
    0.6,
  );
}

/** A stack of hay bales in three steps: 3.6 m by 2.4 m, 2.2 m tall. */
export function hayStack(b: PropBuilder): void {
  slab(b, [-1.8, 0, -1.2], [1.8, 0.75, 1.2], PROP.hay, true);
  slab(b, [-1.8, 0.75, -0.9], [1.8, 1.5, 0.9], PROP.hay);
  slab(b, [-1.5, 1.5, -0.6], [1.5, 2.2, 0.6], PROP.hay);
  const seam = PROP.hayDark;
  for (const x of [-0.9, 0, 0.9]) {
    panel(b, 'front', x - 0.04, x + 0.04, 0, 0.75, 1.21, seam);
    panel(b, 'front', x - 0.04, x + 0.04, 0.75, 1.5, 0.91, seam);
  }
  for (const x of [-0.5, 0.5]) panel(b, 'front', x - 0.04, x + 0.04, 1.5, 2.2, 0.61, seam);
}

const family = 'farm building';
export const farmBuildingProps: PropSpec[] = [
  { id: 'barn:red', family, budget: 130, size: [16.95, 8.55, 18.7], build: (b) => barn(b, 'red') },
  {
    id: 'barn:white',
    family,
    budget: 130,
    size: [16.95, 8.55, 18.7],
    build: (b) => barn(b, 'white'),
  },
  { id: 'grainBin', family, budget: 70, size: [9.4, 8.4, 9.4], build: grainBin },
  { id: 'pumpHouse', family, budget: 90, size: [4.2, 3.3, 4.1], build: pumpHouse },
  { id: 'tankHouse', family, budget: 90, size: [5, 11.2, 5], build: tankHouse },
  { id: 'farmhouse', family, budget: 150, size: [7.9, 9.4, 12.25], build: farmhouse },
  { id: 'produceStand', family, budget: 170, size: [4.2, 2.7, 3.1], build: produceStand },
  { id: 'hayStack', family, budget: 70, size: [3.6, 2.2, 2.4], build: hayStack },
];
