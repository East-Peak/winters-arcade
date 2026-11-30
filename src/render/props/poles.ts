import type { Vec3 } from '../meshBuilder';
import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { PropBuilder, ribbon, stringWire, tube, beam, nth } from './propKit';

/** Where the crossarm sits on a utility pole, meters up. */
export const POLE_ARM_HEIGHT = 9.9;
/** Meters between the poles of one span. */
export const POLE_SPAN = 35;
const POLE_HEIGHT = 10.5;
const PIN_X = [-1.0, 0, 1.0] as const;
const PIN_TOP = POLE_ARM_HEIGHT + 0.07 + 0.18;

/** A wood utility pole with a crossarm, braces, and three insulator pins. Wires run along z. */
export function utilityPole(b: PropBuilder): void {
  b.cone([0, 0, 0], 0.2, 0.12, POLE_HEIGHT, 5, PROP.postWeathered);
  beam(b, [-1.2, POLE_ARM_HEIGHT, 0], [1.2, POLE_ARM_HEIGHT, 0], 0.1, 0.14, PROP.woodDark);
  for (const s of [-1, 1]) {
    ribbon(
      b,
      [s * 0.1, POLE_ARM_HEIGHT - 0.7, 0.07],
      [s * 0.7, POLE_ARM_HEIGHT - 0.07, 0.07],
      0.08,
      PROP.woodDark,
    );
  }
  for (const x of PIN_X) {
    b.cone([x, POLE_ARM_HEIGHT + 0.07, 0], 0.05, 0.03, 0.18, 3, PROP.concreteDark);
  }
}

/** Two poles 35 m apart with three wires sagging between them. */
export function utilityPoleSpan(b: PropBuilder): void {
  for (const z of [0, POLE_SPAN]) b.at([0, 0, z], 0, () => utilityPole(b));
  for (const x of PIN_X) {
    stringWire(b, [x, PIN_TOP, 0], [x, PIN_TOP, POLE_SPAN], 0.7, 3, PROP.wire);
  }
}

const TOWER_BASE = 3.2;
const TOWER_ARMS: readonly [number, number][] = [
  [16, 5.6],
  [21.5, 5.6],
  [27, 5.6],
];

/** A steel lattice transmission tower, about 30 m, four tapering legs and three crossarms. Under 120 triangles. */
export function latticeTower(b: PropBuilder): void {
  const top = 26;
  const topHalf = 0.5;
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const at = (cx: number, cz: number, half: number, y: number): Vec3 => [cx * half, y, cz * half];
  for (const [cx, cz] of corners) {
    tube(b, at(cx, cz, TOWER_BASE, 0.025), at(cx, cz, topHalf, top), 0.18, PROP.steelGray);
  }
  tube(b, [0, top, 0], [0, 30, 0], 0.15, PROP.steelGray);
  const halfAt = (y: number): number => TOWER_BASE + ((topHalf - TOWER_BASE) * y) / top;
  // X bracing up the lower faces
  for (let i = 0; i < 4; i++) {
    const [c0x, c0z] = nth(corners, i);
    const [c1x, c1z] = nth(corners, (i + 1) % 4);
    const [y0, y1] = [2, 13];
    ribbon(b, at(c0x, c0z, halfAt(y0), y0), at(c1x, c1z, halfAt(y1), y1), 0.2, PROP.steelDark);
    ribbon(b, at(c1x, c1z, halfAt(y0), y0), at(c0x, c0z, halfAt(y1), y1), 0.2, PROP.steelDark);
  }
  for (const [y, reach] of TOWER_ARMS) {
    tube(b, [-reach, y, 0], [reach, y, 0], 0.16, PROP.steelGray);
    for (const s of [-1, 1])
      ribbon(b, [s * reach, y, 0], [s * reach, y - 2.2, 0], 0.15, PROP.concreteDark);
  }
}

const family = 'pole';
export const poleProps: PropSpec[] = [
  { id: 'utilityPole', family, budget: 60, size: [2.4, 10.5, 0.4], build: utilityPole },
  { id: 'utilityPoleSpan', family, budget: 165, size: [2.4, 10.5, 35.4], build: utilityPoleSpan },
  { id: 'latticeTower', family, budget: 119, size: [11.4, 30, 6.8], build: latticeTower },
];
