import { HILL_TOWN_SIZES } from './hillTownSizes';
import { spectator } from './spectators';
import { leanGap, CROWD_BARRIER_TOP } from './person';
import { dressingProps } from './courseDressing';
import { frontageBuilding } from './residential';
import { extrudeZ, panel, slab, tube, type PropBuilder } from './propKit';
import { pixelText } from './rangeSigns';
import { goldPerson } from './goldPeople';
import { storeGoods } from './goldRush';
import type { PropSpec } from './propHarness';

const cream = 0xf0e4c9;
const kit = (id: string) => dressingProps.find((p) => p.id === id)!;
const white = 0xf6f0db,
  brick = 0xa94c3d,
  iron = 0x292c2b;
/** Paired front gables: the white edge is geometry, never a copied texture. */
function gable(
  b: PropBuilder,
  x: number,
  half: number,
  eave: number,
  rise: number,
  z0: number,
  z1: number,
  wall: number,
  roof: number,
) {
  extrudeZ(
    b,
    [
      [x - half, eave],
      [x + half, eave],
      [x, eave + rise],
    ],
    z0,
    z1,
    wall,
    {
      colorOf: (n) => (n[1] > 0.1 ? roof : wall),
    },
  );
  for (const side of [-1, 1])
    tube(b, [x + side * half, eave, z1 + 0.03], [x, eave + rise, z1 + 0.03], 0.09, white);
}
function porch(b: PropBuilder, width: number, y: number, ironRail = false) {
  const rail = ironRail ? iron : white;
  slab(b, [-width / 2, y, 3], [width / 2, y + 0.18, 5], white, true);
  for (const x of [-width / 2 + 0.2, -width / 6, width / 6, width / 2 - 0.2]) {
    slab(b, [x - 0.17, 0, 4.62], [x + 0.17, 0.65, 4.96], brick, true);
    tube(b, [x, 0.65, 4.8], [x, y + 0.16, 4.8], 0.085, white);
  }
  for (const level of [y + 0.3, y + 1.05])
    tube(b, [-width / 2 + 0.2, level, 4.8], [width / 2 - 0.2, level, 4.8], 0.045, rail);
  for (let x = -width / 2 + 0.3; x < width / 2; x += 0.45)
    tube(b, [x, y + 0.18, 4.8], [x, y + 1.05, 4.8], 0.027, rail);
}
function storefront(b: PropBuilder, variant = 0) {
  const v = variant % 4,
    masonry = v === 0 || v === 3;
  const wall = [brick, 0xb6d1d7, cream, 0x8d4334][v]!;
  const height = [7.4, 7, 6.3, 8.5][v]!;
  b.at([0, 0, -1], 0, () => frontageBuilding(b, 12, 8, height, false, false, 'main-street/retail'));
  slab(b, [-6, 3.2, 2.9], [6, height, 3.03], wall, true);
  porch(b, 12, 3.1, masonry);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) {
    panel(b, 'front', x - 0.55, x + 0.55, 4.65, Math.min(height - 0.3, 6.3), 3.05, white);
    panel(b, 'front', x - 0.43, x + 0.43, 4.78, Math.min(height - 0.4, 6.18), 3.06, 0x496578);
  }
  if (masonry) {
    slab(b, [-6, height, 2.8], [6, height + 0.25, 3.12], white, true);
    for (let y = 3.5; y < height; y += 0.45) panel(b, 'front', -6, 6, y, y + 0.025, 3.04, 0x784339);
  } else {
    for (const x of [-3, 3]) gable(b, x, 3, height, 3.1, -5, 3.05, wall, 0x994c3c);
    for (let y = 3.6; y < height; y += 0.42) panel(b, 'front', -6, 6, y, y + 0.025, 3.04, 0x889b91);
  }
  // Vertical generic trade words on a dark hanging board, gold geometry lettering.
  tube(b, [5.45, 7, 3.05], [5.45, 7, 4.8], 0.06, iron);
  slab(b, [5.0, 3.7, 4.7], [5.9, 6.85, 4.85], iron, true);
  const word = ['ASSAY', 'HOTEL', 'STORE', 'SALOON'][v]!;
  [...word].forEach((c, i) => pixelText(b, c, 5.45, 6.35 - i * 0.44, 0.052, 0xe4b957, 4.86));
  if (v === 0) b.at([-4.4, 0, 4.1], 0, () => storeGoods(b), 0.65);
}
function firehouse(b: PropBuilder) {
  slab(b, [-3.2, 0, -5], [3.2, 8.1, 3], brick, true);
  for (let y = 0.5; y < 8; y += 0.45) panel(b, 'front', -3.2, 3.2, y, y + 0.025, 3.01, 0x783c32);
  panel(b, 'front', -1.9, 1.9, 0, 2.9, 3.02, white);
  for (const x of [-1.2, 0, 1.2]) panel(b, 'front', x - 0.38, x + 0.38, 2, 2.65, 3.03, 0x496578);
  for (const x of [-1.6, 0, 1.6]) {
    panel(b, 'front', x - 0.48, x + 0.48, 4.5, 6.6, 3.02, white);
    panel(b, 'front', x - 0.35, x + 0.35, 4.65, 6.45, 3.03, 0x496578);
  }
  porch(b, 6.4, 3.3);
  for (const x of [-3, 3]) tube(b, [x, 3.4, 4.8], [x, 7.2, 4.8], 0.095, white);
  slab(b, [-3.3, 7.15, 3], [3.3, 7.35, 5], white, true);
  gable(b, 0, 3.35, 8.1, 1.9, -5, 3.05, white, white);
  // An open bell cupola: four posts around a visible brass bell.
  slab(b, [-1, 9.55, -1], [1, 9.95, 1], 0xffffff, true);
  for (const x of [-0.85, 0.85])
    for (const z of [-0.85, 0.85]) tube(b, [x, 9.95, z], [x, 11.35, z], 0.12, 0xffffff);
  b.cone([0, 10, 0], 0.46, 0.22, 0.65, 8, 0xc2a05d);
  tube(b, [0, 10.65, 0], [0, 11.3, 0], 0.04, iron);
  slab(b, [-1.05, 11.2, -1.05], [1.05, 11.4, 1.05], 0xffffff, true);
  gable(b, 0, 1.15, 11.4, 0.55, -1.15, 1.15, 0xffffff, 0xffffff);
}
function lamp(b: PropBuilder) {
  b.cone([0, 0, 0], 0.23, 0.12, 0.45, 6, iron);
  tube(b, [0, 0.4, 0], [0, 3.2, 0], 0.065, iron);
  b.cone([0, 3.1, 0], 0.17, 0.3, 0.6, 4, 0xf4d893);
  for (const x of [-0.18, 0.18])
    for (const z of [-0.18, 0.18]) tube(b, [x, 3.15, z], [x, 3.7, z], 0.024, iron);
  b.cone([0, 3.7, 0], 0.38, 0, 0.35, 4, iron);
}
function barrier(b: PropBuilder, variant = 0) {
  if (variant)
    b.at([0, 0, -0.55], 0, () =>
      goldPerson(b, variant === 2 ? 'pick' : variant === 3 ? 'dress' : 'pan'),
    );
  else b.at([0, 0, -leanGap(0)], 0, () => spectator(b, 'leaning', 0, true));
  for (const x of [-2.4, 2.4])
    slab(b, [x - 0.07, 0, -0.3], [x + 0.07, CROWD_BARRIER_TOP, 0.3], 0xf2eee2, true);
  for (const y of [0.3, CROWD_BARRIER_TOP - 0.12])
    slab(b, [-2.5, y, -0.08], [2.5, y + 0.12, 0.08], 0xf2eee2, true);
  slab(b, [-2.35, 0.55, -0.09], [2.35, 1.35, 0.09], cream, true);
  for (const x of [-1.7, 0, 1.7]) panel(b, 'front', x - 0.4, x + 0.4, 0.7, 1.2, 0.1, 0xa95743);
}
function mesh(b: PropBuilder) {
  for (const x of [-2.5, 2.5]) tube(b, [x, 0, 0], [x, 1.5, 0], 0.04, 0x80664d);
  for (const y of [0.25, 0.55, 0.85, 1.15, 1.4])
    slab(b, [-2.5, y, -0.025], [2.5, y + 0.05, 0.025], 0xe87728, true);
  for (let x = -2.4; x < 2.5; x += 0.4)
    slab(b, [x, 0.25, -0.025], [x + 0.04, 1.45, 0.025], 0xe87728, true);
}
export const hillTownProps: PropSpec[] = [
  {
    id: 'hillTownPicket',
    family: 'town',
    budget: 600,
    size: HILL_TOWN_SIZES.hillTownPicket!,
    build: (b) => b.at([0, 0, 0], 0, () => kit('dressingPicket').build(b), 1.5),
  },
  {
    id: 'hillTownFirehouse',
    family: 'town',
    budget: 900,
    size: HILL_TOWN_SIZES.hillTownFirehouse!,
    build: firehouse,
  },
  {
    id: 'hillTownLamp',
    family: 'town',
    budget: 200,
    size: HILL_TOWN_SIZES.hillTownLamp!,
    build: lamp,
  },
  {
    id: 'hillTownStore',
    family: 'town',
    budget: 1400,
    // Prop-sheet dimensions of variant zero; planner uses the tallest roof envelope.
    size: [12, 7.65, 10],
    build: storefront,
  },
  {
    id: 'hillTownCottage',
    family: 'town',
    budget: 650,
    size: HILL_TOWN_SIZES.hillTownCottage!,
    build: (b, v = 0) => {
      kit('dressingCottage').build(b, v % 2 ? 6 : 0);
      b.at([3.5, 0.3, 3.6], 0, () => kit('dressingFlag').build(b));
    },
  },
  {
    id: 'hillTownBarrier',
    family: 'town',
    budget: 700,
    size: HILL_TOWN_SIZES.hillTownBarrier!,
    build: barrier,
  },
  {
    id: 'hillTownMesh',
    family: 'town',
    budget: 240,
    size: HILL_TOWN_SIZES.hillTownMesh!,
    build: mesh,
  },
  {
    id: 'hillTownPine',
    family: 'nature',
    budget: 100,
    size: HILL_TOWN_SIZES.hillTownPine!,
    build: (b) => {
      tube(b, [0, 0, 0], [0, 12, 0], 0.3, 0x594c39);
      for (const [y, r, h] of [
        [5, 3.5, 6],
        [8, 2.8, 5],
        [11, 2, 5],
      ])
        b.cone([0, y!, 0], r!, 0, h!, 8, 0x294f3b);
    },
  },
];
