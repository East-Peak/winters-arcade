import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { type PropBuilder, ribbon, slab, tint, tube } from './propKit';

/*
 * What a farm field and a small-town finish have, as flat library props: an irrigation wheel line, parked cars for a
 * field lot, portable toilets, pop-up tents, course tape on stakes, and the town's water tower. Facing +z; a wheel line
 * runs along z.
 */

/** A wheel line: a 48 m pipe on five 1.8 m wheels 12 m apart, a drive motor at one end. */
export function wheelLine(b: PropBuilder): void {
  const r = 0.9;
  const hub = r + 0.04;
  tube(b, [0, hub, -24], [0, r, 24], 0.07, PROP.galvanized);
  for (let k = 0; k < 5; k++) {
    const z = -24 + k * 12;
    const at = (a: number): [number, number, number] => [
      0,
      hub + Math.sin(a) * r,
      z + Math.cos(a) * r,
    ];
    for (let i = 0; i < 8; i++) {
      const [a0, a1] = [(i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2];
      tube(b, at(a0), at(a1), 0.035, PROP.steelDark);
      if (i % 2 === 0) tube(b, [0, hub, z], at(a0), 0.02, PROP.steelDark);
    }
  }
  slab(b, [-0.4, 0.2, -26], [0.4, 1.0, -24.4], 0x3d6a4a, true);
}

const CAR = [0xf0eee8, 0xb9bec2, 0x3f78b8, 0xc2402f, 0x4f8a5b, 0xd8c690] as const;

/** A parked car, 4.4 m by 1.8 m, in one of six colors, nose along z. */
export function parkedCar(b: PropBuilder, variant: number): void {
  const body = CAR[variant % CAR.length]!;
  slab(b, [-0.9, 0.3, -2.2], [0.9, 0.95, 2.2], body, true);
  slab(b, [-0.8, 0.95, -1.1], [0.8, 1.5, 1.2], tint(body, 0.92), true);
  slab(b, [-0.82, 1.0, -0.95], [0.82, 1.42, 1.05], PROP.glass, true);
  for (const x of [-0.92, 0.92])
    for (const z of [-1.4, 1.4])
      slab(b, [x - 0.1, 0, z - 0.34], [x + 0.1, 0.68, z + 0.34], PROP.lampBlack, true);
}

/** A portable toilet: a 1.2 m box, 2.3 m tall, a pale roof, a darker door. */
export function portaToilet(b: PropBuilder, variant: number): void {
  const wall = variant % 2 === 0 ? 0x3f78b8 : 0x4b8f5a;
  slab(b, [-0.6, 0, -0.6], [0.6, 2.2, 0.6], wall, true);
  slab(b, [-0.65, 2.2, -0.65], [0.65, 2.32, 0.65], 0xe6e4dc, true);
  slab(b, [-0.4, 0.15, 0.6], [0.4, 2.0, 0.64], tint(wall, 0.7), true);
}

const TENT = [0xf0eee6, 0x2f6fb5, 0xc8402c] as const;

/** A 3 m pop-up tent: four legs and a pyramid canopy with a short valance. Colors: white, blue, red. */
export function popupTent(b: PropBuilder, variant: number): void {
  const c = TENT[variant % TENT.length]!;
  for (const x of [-1.4, 1.4])
    for (const z of [-1.4, 1.4])
      slab(b, [x - 0.04, 0, z - 0.04], [x + 0.04, 2.3, z + 0.04], PROP.galvanized, true);
  const [lo, hi] = [1.6, 3.0];
  const e = (x: number, z: number): [number, number, number] => [x, 2.3, z];
  const p: [number, number, number] = [0, hi, 0];
  b.quad(e(-lo, lo), e(lo, lo), p, p, c);
  b.quad(e(lo, -lo), e(-lo, -lo), p, p, c);
  b.quad(e(lo, lo), e(lo, -lo), p, p, tint(c, 0.85));
  b.quad(e(-lo, -lo), e(-lo, lo), p, p, tint(c, 0.85));
  b.quad([-lo, 2.0, lo], [lo, 2.0, lo], e(lo, lo), e(-lo, lo), tint(c, 0.9));
  b.quad([lo, 2.0, -lo], [-lo, 2.0, -lo], e(-lo, -lo), e(lo, -lo), tint(c, 0.9));
}

/** Course tape on stakes, 8 m: five stakes, two strands of red and white tape. */
export function courseTape(b: PropBuilder): void {
  for (let k = 0; k <= 4; k++)
    slab(b, [-0.03, 0, k * 2 - 0.03], [0.03, 1.1, k * 2 + 0.03], PROP.postWood, true);
  for (const y of [0.75, 1.0]) {
    for (let k = 0; k < 8; k++)
      ribbon(b, [0.04, y, k], [0.04, y, k + 1], 0.05, k % 2 === 0 ? PROP.signRed : PROP.signWhite);
  }
}

/** The water tower: four braced legs, a round tank with a conical roof and a ladder, 24 m. Faces +z. */
export function waterTower(b: PropBuilder): void {
  const [base, top, legTop] = [3.2, 2.2, 15];
  const leg = (sx: number, sz: number, y: number): [number, number, number] => {
    const t = y / legTop;
    return [sx * (base + (top - base) * t), y, sz * (base + (top - base) * t)];
  };
  for (const sx of [-1, 1] as const)
    for (const sz of [-1, 1] as const)
      tube(b, leg(sx, sz, 0.2), leg(sx, sz, legTop), 0.16, PROP.galvanized);
  for (const y of [5, 10, 15]) {
    for (const [a, c] of [
      [
        [-1, -1],
        [1, -1],
      ],
      [
        [1, -1],
        [1, 1],
      ],
      [
        [1, 1],
        [-1, 1],
      ],
      [
        [-1, 1],
        [-1, -1],
      ],
    ] as const) {
      ribbon(b, leg(a[0], a[1], y), leg(c[0], c[1], y), 0.1, PROP.steelDark);
    }
  }
  for (const y of [0, 5, 10]) {
    ribbon(b, leg(-1, 1, y), leg(1, 1, y + 5), 0.07, PROP.steelDark);
    ribbon(b, leg(1, 1, y), leg(-1, 1, y + 5), 0.07, PROP.steelDark);
  }
  b.cone([0, legTop, 0], 4.4, 4.4, 6, 12, 0xcfd2cc);
  b.cone([0, legTop + 6, 0], 4.6, 0, 2.2, 12, 0x7b7f80);
  slab(b, [-0.12, 0, 3.0], [0.12, legTop + 5, 3.2], PROP.steelDark, true);
}

const family = 'field';
export const fieldProps: PropSpec[] = [
  { id: 'wheelLine', family, budget: 400, size: [0.8, 1.85, 50.93], build: wheelLine },
  ...[0, 1, 2, 3].map((v): PropSpec => ({
    id: `parkedCar:${v}`,
    family,
    budget: 80,
    size: [2.04, 1.5, 4.4],
    build: (b) => parkedCar(b, v),
  })),
  {
    id: 'portaToilet:0',
    family,
    budget: 40,
    size: [1.3, 2.32, 1.3],
    build: (b) => portaToilet(b, 0),
  },
  {
    id: 'portaToilet:1',
    family,
    budget: 40,
    size: [1.3, 2.32, 1.3],
    build: (b) => portaToilet(b, 1),
  },
  ...[0, 1, 2].map((v): PropSpec => ({
    id: `popupTent:${v}`,
    family,
    budget: 80,
    size: [3.2, 3, 3.2],
    build: (b) => popupTent(b, v),
  })),
  { id: 'courseTape', family, budget: 120, size: [0.07, 1.1, 8.06], build: courseTape },
  { id: 'waterTower', family, budget: 500, size: [9.2, 23.23, 9.2], build: waterTower },
];
