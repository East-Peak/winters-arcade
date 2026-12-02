import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { beam, ngon, plate, PropBuilder, slab, solid, tube, wheel } from './propKit';

/** Farm machines, water works and livestock. Vehicles face +z; origin at the ground under the middle of the footprint. */

const TOPS = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 2, 6, 7],
  [0, 3, 7, 4],
  [1, 2, 6, 5],
] as const;

/** An orchard tractor (2.7 m tall at the roll bar) towing a red wagon: 9 m end to end, tractor in front. */
export function tractorWagon(b: PropBuilder): void {
  const rim = PROP.tractorOrange;
  // tractor: hood, deck, seat, roll bar, exhaust
  slab(b, [-0.4, 0.75, 0.9], [0.4, 1.45, 2.9], PROP.tractorGreen, true);
  b.quad([-0.3, 0.9, 2.91], [0.3, 0.9, 2.91], [0.3, 1.3, 2.91], [-0.3, 1.3, 2.91], PROP.steelDark);
  slab(b, [-0.5, 0.7, -0.6], [0.5, 0.95, 0.9], PROP.tractorGreen, true);
  slab(b, [-0.25, 0.95, -0.4], [0.25, 1.4, 0.1], PROP.tireBlack, true);
  for (const x of [-0.5, 0.5]) tube(b, [x, 0.95, -0.55], [x, 2.5, -0.55], 0.05, rim);
  beam(b, [-0.55, 2.5, -0.55], [0.55, 2.5, -0.55], 0.1, 0.08, rim);
  tube(b, [0.25, 1.45, 2.4], [0.25, 2.2, 2.4], 0.05, PROP.steelDark);
  for (const s of [-1, 1] as const) {
    wheel(b, [s * 0.9, 0.8, 0], 0.8, 0.4, 8, PROP.tireBlack, rim, s);
    wheel(b, [s * 0.75, 0.45, 2.0], 0.45, 0.22, 6, PROP.tireBlack, rim, s);
  }
  // wagon: drawbar, a red bed with low sides, four small wheels
  beam(b, [0, 0.7, -0.4], [0, 0.7, -2.4], 0.1, 0.1, PROP.steelDark);
  const [z0, z1] = [-6.6, -2.4];
  slab(b, [-1.0, 0.85, z0], [1.0, 0.95, z1], PROP.wagonRed, true);
  slab(b, [-1.0, 0.95, z0], [-0.94, 1.45, z1], PROP.wagonRed, true);
  slab(b, [0.94, 0.95, z0], [1.0, 1.45, z1], PROP.wagonRed, true);
  slab(b, [-0.94, 0.95, z0], [0.94, 1.45, z0 + 0.06], PROP.wagonRed, true);
  slab(b, [-0.94, 0.95, z1 - 0.06], [0.94, 1.45, z1], PROP.wagonRed, true);
  for (const s of [-1, 1] as const) {
    for (const z of [-3.4, -5.6])
      wheel(b, [s * 1.05, 0.45, z], 0.45, 0.18, 6, PROP.tireBlack, PROP.galvanized, s);
  }
}

/** A tractor unit hauling two open trailers loaded with red tomatoes: 25.7 m long, 3.5 m to the cab roof. */
export function haulingTruck(b: PropBuilder): void {
  // tractor unit
  beam(b, [0, 0.9, -3.2], [0, 0.9, 3.6], 0.9, 0.35, PROP.steelDark);
  slab(b, [-1.2, 1.1, -0.6], [1.2, 3.5, 2.2], PROP.truckBlue, true);
  slab(b, [-0.9, 1.1, 2.2], [0.9, 2.2, 3.7], PROP.truckBlue, true);
  b.quad([-0.85, 2.3, 2.21], [0.85, 2.3, 2.21], [0.85, 3.2, 2.21], [-0.85, 3.2, 2.21], PROP.glass);
  b.quad([1.21, 2.3, 1.8], [1.21, 2.3, 0.2], [1.21, 3.2, 0.2], [1.21, 3.2, 1.8], PROP.glass);
  b.quad([-1.21, 2.3, 0.2], [-1.21, 2.3, 1.8], [-1.21, 3.2, 1.8], [-1.21, 3.2, 0.2], PROP.glass);
  for (const x of [-0.95, 0.95]) tube(b, [x, 1.8, -0.85], [x, 3.8, -0.85], 0.07, PROP.galvanized);
  slab(b, [-0.7, 1.05, -3.0], [0.7, 1.2, -0.8], PROP.tireBlack, true);
  for (const s of [-1, 1] as const) {
    wheel(b, [s * 0.95, 0.55, 2.9], 0.55, 0.3, 6, PROP.tireBlack, PROP.galvanized, s);
    slab(b, [s * 1.0 - 0.15, 0, -3.5], [s * 1.0 + 0.15, 1.1, -1.0], PROP.tireBlack, true);
  }
  // two trailers, each an open tapered tub with its load heaped on top, a frame, and a bogie on each side
  [-3.0, -13.0].forEach((front) => {
    const back = front - 9;
    beam(b, [0, 0.95, back], [0, 0.95, front + 1.0], 0.5, 0.3, PROP.steelDark);
    solid(
      b,
      [
        [-1.0, 1.1, back],
        [1.0, 1.1, back],
        [1.0, 1.1, front],
        [-1.0, 1.1, front],
        [-1.25, 3.0, back],
        [1.25, 3.0, back],
        [1.25, 3.0, front],
        [-1.25, 3.0, front],
      ],
      TOPS,
      PROP.galvanized,
      { hideBottom: true, hideTop: true },
    );
    // the load, heaped above the rim
    solid(
      b,
      [
        [-1.15, 2.9, back + 0.1],
        [1.15, 2.9, back + 0.1],
        [1.15, 2.9, front - 0.1],
        [-1.15, 2.9, front - 0.1],
        [-0.8, 3.4, back + 0.8],
        [0.8, 3.4, back + 0.8],
        [0.8, 3.4, front - 0.8],
        [-0.8, 3.4, front - 0.8],
      ],
      TOPS,
      PROP.wagonRed,
      { hideBottom: true },
    );
    for (const s of [-1, 1] as const) {
      slab(
        b,
        [s * 1.1 - 0.15, 0, back + 0.6],
        [s * 1.1 + 0.15, 1.1, back + 3.1],
        PROP.tireBlack,
        true,
      );
    }
  });
}

/** A concrete irrigation standpipe on a pad, with a hand wheel and an outlet: 1.45 m tall. */
export function standpipe(b: PropBuilder): void {
  slab(b, [-0.7, 0, -0.7], [0.7, 0.12, 0.7], PROP.concreteDark, true);
  b.cone([0, 0.12, 0], 0.3, 0.3, 1.28, 8, PROP.concrete);
  b.cone([0, 1.4, 0], 0.2, 0.2, 0.05, 6, PROP.rust);
  tube(b, [0.25, 0.5, 0], [0.7, 0.5, 0], 0.06, PROP.steelDark);
}

/** A stretch of irrigation ditch: a dark channel 2 m wide between two spoil banks, `length` long along z. */
export function ditchSegment(b: PropBuilder, length: number): void {
  for (const s of [-1, 1]) {
    const bank = (y0: number, x: number, y: number): [number, number, number] => [s * x, y, y0];
    const verts: [number, number, number][] = [];
    for (const z of [0, length]) {
      for (const [x, y] of [
        [1.0, 0],
        [1.5, 0.7],
        [2.6, 0.7],
        [3.6, 0],
      ] as const)
        verts.push(bank(z, x, y));
    }
    solid(
      b,
      verts,
      [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [1, 2, 6, 5],
        [2, 3, 7, 6],
      ],
      PROP.bank,
      { hideBottom: true, colorOf: (n) => (n[1] > 0.9 ? PROP.bank : PROP.bankDark) },
    );
  }
  b.quad([-1.0, 0.04, 0], [-1.0, 0.04, length], [1.0, 0.04, length], [1.0, 0.04, 0], PROP.ditch);
}

/** A concrete culvert headwall with a dark round opening and two angled wing walls: 3.6 m wide, 1.3 m high. */
export function culvertHeadwall(b: PropBuilder): void {
  slab(b, [-1.8, 0, -0.2], [1.8, 1.3, 0.2], PROP.concrete, true);
  plate(b, ngon(0, 0.65, 0.58, 8, Math.PI / 8), 0.205, PROP.concreteDark);
  plate(b, ngon(0, 0.65, 0.45, 8, Math.PI / 8), 0.21, PROP.signBlack);
  for (const s of [-1, 1] as const) {
    b.at([s * 1.8, 0, 0], s > 0 ? -Math.PI / 4 : (-3 * Math.PI) / 4, () => {
      solid(
        b,
        [
          [0, 0, -0.15],
          [1.6, 0, -0.15],
          [1.6, 0.3, -0.15],
          [0, 1.3, -0.15],
          [0, 0, 0.15],
          [1.6, 0, 0.15],
          [1.6, 0.3, 0.15],
          [0, 1.3, 0.15],
        ],
        TOPS,
        PROP.concrete,
        { hideBottom: true },
      );
    });
  }
}

/** A woolly sheep, 1.2 m nose to tail, 0.9 m to the top of the wool, dark face, ears and legs. */
export function sheep(b: PropBuilder): void {
  b.box([0, 0.5, 0], [0.52, 0.45, 0.9], PROP.wool, 0, 0.85);
  b.box([0, 0.77, -0.05], [0.44, 0.22, 0.7], PROP.wool, 0.15, 0.7);
  slab(b, [-0.09, 0.46, 0.4], [0.09, 0.72, 0.72], PROP.sheepFace, true);
  b.tri([-0.09, 0.7, 0.5], [-0.2, 0.66, 0.46], [-0.09, 0.62, 0.52], PROP.sheepFace);
  b.tri([0.09, 0.62, 0.52], [0.2, 0.66, 0.46], [0.09, 0.7, 0.5], PROP.sheepFace);
  for (const x of [-0.14, 0.14]) {
    for (const z of [-0.3, 0.3]) tube(b, [x, 0, z], [x, 0.3, z], 0.04, PROP.sheepFace);
  }
}

const family = 'farm equipment';
/** A washing line (the cheap flat model; the road draws the smooth one): two posts and five cloths, 5.1 m across. */
export function laundryLine(b: PropBuilder): void {
  for (const x of [-2.5, 2.5]) tube(b, [x, 0, 0], [x, 2.05, 0], 0.05, PROP.woodDark);
  for (const [x, w] of [
    [-1.75, 1.0],
    [-0.75, 0.6],
    [0.1, 0.95],
    [1.05, 0.6],
    [1.8, 0.5],
  ] as const)
    slab(b, [x - w / 2, 0.75, -0.02], [x + w / 2, 1.9, 0.02], PROP.signWhite, true);
}

/** A farm windmill (the cheap flat model): a four-legged tower with the wheel and tail on top, 9.5 m tall. */
export function windmill(b: PropBuilder): void {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      tube(b, [sx * 1.15, 0, sz * 1.15], [sx * 0.4, 8.6, sz * 0.4], 0.06, PROP.galvanized);
  slab(b, [-0.5, 8.6, -0.5], [0.5, 8.8, 0.5], PROP.woodDark, true);
  slab(b, [-0.05, 7.4, 0.7], [0.05, 11.4, 0.8], PROP.galvanized, true);
  slab(b, [-0.03, 8.8, -3.4], [0.03, 9.9, -2], PROP.rust, true);
}

export const farmEquipmentProps: PropSpec[] = [
  { id: 'laundryLine', family, budget: 120, size: [5.1, 2.05, 0.1], build: laundryLine },
  { id: 'windmill', family, budget: 120, size: [2.3, 11.4, 4.55], build: windmill },
  { id: 'tractorWagon', family, budget: 280, size: [2.3, 2.54, 9.5], build: tractorWagon },
  { id: 'haulingTruck', family, budget: 240, size: [2.5, 3.8, 25.7], build: haulingTruck },
  { id: 'standpipe', family, budget: 70, size: [1.4, 1.45, 1.4], build: standpipe },
  { id: 'ditchSegment', family, budget: 40, size: [7.2, 0.7, 8], build: (b) => ditchSegment(b, 8) },
  { id: 'culvertHeadwall', family, budget: 60, size: [6.1, 1.3, 1.45], build: culvertHeadwall },
  { id: 'sheep', family, budget: 60, size: [0.54, 0.88, 1.17], build: sheep },
];
