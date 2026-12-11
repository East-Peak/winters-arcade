import { HILL_TOWN_SIZES } from './hillTownSizes';
import { spectator } from './spectators';
import { leanGap, CROWD_BARRIER_TOP } from './person';
import { dressingProps } from './courseDressing';
import { frontageBuilding } from './residential';
import { panel, slab, tube, type PropBuilder } from './propKit';
import type { PropSpec } from './propHarness';

const cream = 0xf0e4c9;
const kit = (id: string) => dressingProps.find((p) => p.id === id)!;
/** Generic foothill-town composites, with no lettering or landmark likenesses. */
function storefront(b: PropBuilder, variant = 0) {
  const wall = [0xa95743, cream, 0xc49a55, 0x879b7a][variant % 4]!;
  // Reuse the retail windows and entrance, then add the period facade and covered walk.
  b.at([0, 0, -1], 0, () => frontageBuilding(b, 12, 8, 7, false, false, 'main-street/retail'));
  slab(b, [-6, 3.2, 2.9], [6, 7.8, 3.03], wall, true);
  slab(b, [-6, 7.8, 2.8], [6, 8, 3.1], cream, true);
  slab(b, [-6, 3.1, 3], [6, 3.3, 5], cream, true);
  for (const x of [-5.8, -2, 2, 5.8]) {
    tube(b, [x, 0, 4.85], [x, 4.3, 4.85], 0.08, cream);
    panel(b, 'front', Math.max(-5.9, x - 0.55), Math.min(5.9, x + 0.55), 4.6, 6.5, 3.05, 0x496578);
  }
  for (const y of [3.5, 4.25]) tube(b, [-5.8, y, 4.85], [5.8, y, 4.85], 0.055, cream);
  for (let x = -5.5; x < 6; x += 0.65) tube(b, [x, 3.3, 4.85], [x, 4.25, 4.85], 0.025, cream);
  // Wood false fronts have a few broad boards; keep the brick variant's face plain.
  if (variant % 4)
    for (const y of [3.8, 4.4, 5, 5.6, 6.2, 6.8, 7.4])
      panel(b, 'front', -6, 6, y, y + 0.025, 3.04, 0x75664f);
}
function barrier(b: PropBuilder) {
  b.at([0, 0, -leanGap(0)], 0, () => spectator(b, 'leaning', 0, true));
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
    id: 'hillTownStore',
    family: 'town',
    budget: 650,
    size: HILL_TOWN_SIZES.hillTownStore!,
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
