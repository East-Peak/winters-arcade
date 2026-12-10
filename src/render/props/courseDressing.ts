import type { PropSpec } from './propHarness';
import { lazyPair } from './lazyPair';
import { gable, panel, slab, tube, PropBuilder } from './propKit';

const white = 0xf2eee2,
  wood = 0x80664d;
function pennants(b: PropBuilder, y: number, z: number) {
  tube(b, [-4, y, z], [4, y, z], 0.015, wood);
  for (let i = 0; i < 8; i++) {
    const x = -3.8 + i;
    const color = [0xb94f4f, 0xe3ba63, 0x578b9d][i % 3]!;
    b.tri([x, y, z], [x + 0.35, y - 0.42, z], [x + 0.7, y, z], color);
    b.tri([x + 0.7, y, z], [x + 0.35, y - 0.42, z], [x, y, z], color);
  }
}
/** Original composite paint schemes: body, trim, door and roof are varied together. */
export const HOUSE_PAINT = [
  [0xf0e4c9, 0x587568, 0x78474b, 0x54535b],
  [0x9eaf99, 0xfff3db, 0x634958, 0x535b62],
  [0x8eaabd, 0xf4e8d1, 0x874b40, 0x4c5361],
  [0xe7ce87, 0xf9f3e4, 0x42675e, 0x665e59],
  [0xc89897, 0xf7ebd7, 0x4d6371, 0x555664],
  [0x7e8d9e, 0xffedc8, 0x865147, 0x484b52],
  [0xf4f0e5, 0x708c94, 0x895153, 0x5d6065],
] as const;
type HouseShape = 'gable' | 'bay' | 'cottage' | 'turret';
function house(b: PropBuilder, shape: HouseShape, seed: number, near: boolean) {
  const [wall, trim, door, top] = HOUSE_PAINT[seed % HOUSE_PAINT.length]!;
  const tall = shape !== 'cottage',
    h = tall ? 5.8 : 3;
  slab(b, [-5, 0, -4], [5, h, 2.3], wall, true);
  gable(b, [-5, h, -4], [5, h, 2.3], h + 2, top, wall, 0);
  slab(b, [-5, 0, 2.3], [5, 0.25, 4], trim, true);
  slab(b, [-5, 2.65, 2.2], [5, 2.85, 4], top, true);
  // Four-sided posts, without unseen end caps or separate decorative capitals.
  for (const x of [-4.6, -1.6, 1.6, 4.6]) tube(b, [x, 0.25, 3.8], [x, 2.65, 3.8], 0.09, trim);
  for (const x of [-3.3, 3.3]) {
    panel(b, 'front', x - 0.72, x + 0.72, 0.9, 2.2, 2.31, trim);
    if (near) panel(b, 'front', x - 0.58, x + 0.58, 1.02, 2.06, 2.32, 0x496578);
    if (tall) {
      panel(b, 'front', x - 0.72, x + 0.72, 3.6, 5.25, 2.31, trim);
      if (near) panel(b, 'front', x - 0.58, x + 0.58, 3.75, 5.1, 2.32, 0x496578);
    }
  }
  panel(b, 'front', -0.55, 0.55, 0.25, 2.35, 2.32, door);
  if (tall) gable(b, [-2, h, 0.5], [2, h, 3.4], h + 2.2, top, trim, 0);
  if (shape === 'bay') {
    slab(b, [1.7, 0.25, 2.3], [4.5, 5.5, 3.5], wall, true);
    for (const y of [1, 3.8]) {
      panel(b, 'front', 1.9, 4.3, y, y + 1.3, 3.51, trim);
      if (near) panel(b, 'front', 2.1, 4.1, y + 0.15, y + 1.15, 3.52, 0x496578);
    }
    gable(b, [1.6, 5.5, 2.2], [4.6, 5.5, 3.6], 6.3, top, trim, 0);
  }
  if (shape === 'turret') {
    b.cone([-3.3, 0, 1.7], 1.45, 1.45, 6, 6, wall);
    b.cone([-3.3, 6, 1.7], 1.65, 0, 2, 6, top);
    if (near) panel(b, 'front', -3.8, -2.8, 4, 5.3, 3.16, trim);
  }
  if (near) pennants(b, 2.55, 4);
}
function houseModel(shape: HouseShape) {
  return (b: PropBuilder, seed = 0) => {
    const palette = ((seed % 7) + 7) % 7;
    const pair = lazyPair(`painted-house:${shape}:${palette}`, (near) => {
      const model = new PropBuilder();
      house(model, shape, palette, near);
      return {
        build: () => {
          const g = model.build();
          g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
          return g;
        },
      };
    });
    b.tag = 'houses';
    b.placeObject(pair.near, 1, pair.far);
  };
}
function fence(b: PropBuilder, picket: boolean) {
  const color = picket ? white : wood;
  for (const y of [0.35, 0.85]) slab(b, [-4, y, -0.08], [4, y + 0.08, 0.08], color, true);
  for (let x = -3.9; x < 4; x += 0.55) {
    for (const z of [-0.1, 0.1]) {
      const a = [x - 0.07, 0, z] as const,
        c = [x + 0.07, 1.05, z] as const;
      if (z > 0) b.quad(a, [c[0], 0, z], c, [a[0], 1.05, z], color);
      else b.quad([a[0], 1.05, z], c, [c[0], 0, z], a, color);
      if (z > 0) b.tri([a[0], 1.05, z], c, [x, 1.18, z], color);
      else b.tri(c, [a[0], 1.05, z], [x, 1.18, z], color);
    }
  }
}
function tree(b: PropBuilder, bare: boolean) {
  tube(b, [0, 0, 0], [0, 5.5, 0], 0.32, wood);
  for (const [x, z] of [
    [-2.7, 0],
    [2.7, 0],
    [0, -2.7],
    [0, 2.7],
  ]) {
    tube(b, [0, 3, 0], [x!, 6.2, z!], 0.12, wood);
    if (bare) {
      tube(b, [x!, 6.2, z!], [x! * 1.15, 7.6, z! * 1.15], 0.055, wood);
    } else {
      b.cone([x! * 0.55, 4.7, z! * 0.55], 1.7, 1.2, 2.2, 7, 0x66824c);
      b.cone([x! * 0.55, 6.9, z! * 0.55], 1.2, 0, 1.2, 7, 0x789452);
    }
  }
}
function banner(b: PropBuilder) {
  for (const x of [-2.4, 2.4]) slab(b, [x - 0.04, 0, -0.25], [x + 0.04, 1.2, 0.25], 0x999b98, true);
  slab(b, [-2.5, 0.25, -0.05], [2.5, 1.1, 0.05], 0xb94f4f, true);
  for (const x of [-1.9, 0, 1.9])
    slab(b, [x - 0.3, 0.4, 0.055], [x + 0.3, 0.95, 0.065], 0xe3ba63, true);
}
function flag(b: PropBuilder) {
  tube(b, [-0.405, 0, 0], [-0.405, 3.2, 0], 0.04, wood);
  b.quad([-0.405, 2.35, 0], [0.445, 2.35, 0], [0.445, 3.1, 0], [-0.405, 3.1, 0], 0xd16a40);
  b.quad([-0.405, 3.1, 0], [0.445, 3.1, 0], [0.445, 2.35, 0], [-0.405, 2.35, 0], 0xd16a40);
}
function wall(b: PropBuilder) {
  slab(b, [-4, 0, -0.3], [4, 1.6, 0.3], 0x8d8979, true);
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 8; i++)
      panel(
        b,
        'front',
        -3.95 + i,
        -3.05 + i,
        0.08 + row * 0.5,
        0.49 + row * 0.5,
        0.32,
        (row + i) % 2 ? 0x999582 : 0x7e8072,
      );
}
function utility(b: PropBuilder) {
  tube(b, [0, 0, 0], [0, 7.8, 0], 0.14, wood);
  slab(b, [-0.1, 7.2, -0.7], [0.1, 7.35, 0.7], wood, true);
  // Short suspended spans stay in this kit's envelope; never run wires across a corner.
  for (const z of [-0.55, 0.55]) {
    tube(b, [-8, 7.15, z], [0, 7.45, z], 0.018, 0x34363b);
    tube(b, [0, 7.45, z], [8, 7.15, z], 0.018, 0x34363b);
  }
}
/** Plain officials' canopy/table, at the same real scale as the existing pop-up kit. */
function officialTent(b: PropBuilder) {
  for (const x of [-1.4, 1.4])
    for (const z of [-1.4, 1.4])
      slab(b, [x - 0.04, 0, z - 0.04], [x + 0.04, 2.3, z + 0.04], 0x999b98, true);
  const ring = [
    [-1.6, 2.3, 1.6],
    [1.6, 2.3, 1.6],
    [1.6, 2.3, -1.6],
    [-1.6, 2.3, -1.6],
  ] as const;
  for (let i = 0; i < 4; i++) b.tri(ring[i]!, ring[(i + 1) % 4]!, [0, 3, 0], white);
  slab(b, [-1, 0.8, -0.4], [1, 0.9, 0.4], wood, true);
  for (const x of [-0.8, 0.8]) slab(b, [x - 0.05, 0, -0.2], [x + 0.05, 0.8, 0.2], wood, true);
}
// The model sheet consumes this same library, so every new piece has an entry and size/budget.
export const dressingProps: PropSpec[] = [
  {
    id: 'dressingOfficialTent',
    family: 'town',
    budget: 100,
    size: [3.2, 3, 3.2],
    build: officialTent,
  },
  { id: 'dressingUtility', family: 'pole', budget: 160, size: [16.04, 7.8, 1.4], build: utility },
  {
    id: 'dressingVictorian',
    family: 'town',
    budget: 650,
    size: [10, 8, 8.02],
    build: houseModel('gable'),
  },
  {
    id: 'dressingSageVictorian',
    family: 'town',
    budget: 650,
    size: [10, 8, 8.02],
    build: houseModel('bay'),
  },
  {
    id: 'dressingBungalow',
    family: 'town',
    budget: 500,
    size: [10, 5, 8.02],
    build: houseModel('cottage'),
  },
  ...(['bay', 'cottage', 'turret'] as const).map((shape) => ({
    id: { bay: 'dressingBayHouse', cottage: 'dressingCottage', turret: 'dressingTurret' }[shape],
    family: 'town',
    budget: 350,
    size: [10, shape === 'cottage' ? 5 : 8, 8.02] as const,
    build: houseModel(shape),
  })),
  {
    id: 'dressingPicket',
    family: 'town',
    budget: 600,
    size: [8, 1.18, 0.2],
    build: (b) => fence(b, true),
  },
  {
    id: 'dressingWoodFence',
    family: 'town',
    budget: 600,
    size: [8, 1.18, 0.2],
    build: (b) => fence(b, false),
  },
  { id: 'dressingBanner', family: 'town', budget: 80, size: [5, 1.2, 0.5], build: banner },
  { id: 'dressingFlag', family: 'town', budget: 40, size: [0.89, 3.2, 0.08], build: flag },
  { id: 'dressingWall', family: 'town', budget: 350, size: [8, 1.6, 0.62], build: wall },
  {
    id: 'dressingTree',
    family: 'nature',
    budget: 250,
    size: [6.4, 8.1, 6.4],
    build: (b) => tree(b, false),
  },
  {
    id: 'dressingBareTree',
    family: 'nature',
    budget: 180,
    size: [6.32, 7.65, 6.32],
    build: (b) => tree(b, true),
  },
];
