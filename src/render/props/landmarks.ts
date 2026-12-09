import type { PropSpec } from './propHarness';
import { produceStand } from './farmBuildings';
import { PROP } from './propPalette';
import { type PropBuilder, beam, ribbon, slab, tint, tube } from './propKit';
import { pixelText } from './rangeSigns';

/*
 * The one memorable thing of each empty stretch: a hilltop radio mast (the climb; its red beacon blinks, see
 * moments.ts), and on the descent a hay barn with a rusted roof and a roadside fruit stand with a hand-lettered board.
 */

/** The mast's height: where the beacon sits, metres above its foot. */
export const MAST_TOP = 58;
const BAND = 7.25;
const RED = 0xd8301c;
const WHITE = 0xf0eee6;

/** A triangular lattice mast, banded red and white, with a few dishes, an equipment hut and a fenced yard. */
export function radioMast(b: PropBuilder): void {
  const legAt = (k: number, y: number): [number, number, number] => {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
    const r = 2.4 - 1.5 * (y / MAST_TOP);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const levels = 14;
  for (let i = 0; i < levels; i++) {
    const [y0, y1] = [i === 0 ? 0.1 : (i * MAST_TOP) / levels, ((i + 1) * MAST_TOP) / levels];
    const band = Math.floor(y0 / BAND) % 2 === 0 ? RED : WHITE;
    for (let k = 0; k < 3; k++) {
      tube(b, legAt(k, y0), legAt(k, y1), 0.2, band);
      const j = (k + 1) % 3;
      // The diagonals alternate with the leg, the ring at the top of each section ties the three legs.
      ribbon(b, legAt(k, y0), legAt(j, y1), 0.1, PROP.galvanized);
      ribbon(b, legAt(k, y1), legAt(j, y1), 0.12, PROP.galvanized);
    }
  }
  // The top: a mast stub, the beacon's cage, and three panel antennas with a dish below.
  tube(b, [0, MAST_TOP - 1, 0], [0, MAST_TOP + 0.4, 0], 0.06, PROP.steelDark);
  slab(b, [-0.15, MAST_TOP - 0.1, -0.15], [0.15, MAST_TOP + 0.15, 0.15], PROP.steelDark, true);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const [x, z] = [Math.cos(a) * 0.8, Math.sin(a) * 0.8];
    slab(
      b,
      [x - 0.12, MAST_TOP - 5.2, z - 0.08],
      [x + 0.12, MAST_TOP - 2.8, z + 0.08],
      WHITE,
      true,
    );
  }
  const dishY = MAST_TOP - 11;
  slab(b, [1.0, dishY - 0.7, -0.07], [2.4, dishY + 0.7, 0.07], WHITE, true);
  // The hut, with a door and a roof slab, and the yard fenced with posts and wire.
  slab(b, [3, 0, -1.2], [6, 2.6, 1.4], 0xd9d4c4, true);
  slab(b, [2.9, 2.6, -1.3], [6.1, 2.75, 1.5], PROP.roofGray, true);
  slab(b, [4, 0, 1.41], [5, 2.1, 1.44], PROP.door, true);
  const [x0, x1, z0, z1] = [-4, 8, -5, 5];
  const post = (x: number, z: number): void =>
    slab(b, [x - 0.07, 0, z - 0.07], [x + 0.07, 2.2, z + 0.07], PROP.postWeathered, true);
  for (let x = x0; x <= x1; x += 3) for (const z of [z0, z1]) post(x, z);
  for (let z = z0 + 2.5; z < z1; z += 2.5) for (const x of [x0, x1]) post(x, z);
  for (const y of [0.5, 1.1, 1.7, 2.15]) {
    ribbon(b, [x0, y, z0], [x1, y, z0], 0.03, PROP.wire);
    ribbon(b, [x0, y, z1], [x1, y, z1], 0.03, PROP.wire);
    ribbon(b, [x0, y, z0], [x0, y, z1], 0.03, PROP.wire);
    ribbon(b, [x1, y, z0], [x1, y, z1], 0.03, PROP.wire);
  }
}

const RUST = 0x9a5a3c;
const RUST_DARK = 0x7e4630;

/** An open hay barn on poles: a rusted corrugated gable roof, the hay stacked inside, a few bales in front. Faces +z. */
export function hayBarn(b: PropBuilder): void {
  const [hx, hz] = [5.5, 3.2];
  for (const x of [-hx + 0.2, -hx / 2, 0, hx / 2, hx - 0.2])
    for (const z of [-hz + 0.2, hz - 0.2])
      slab(b, [x - 0.12, 0, z - 0.12], [x + 0.12, 4.2, z + 0.12], PROP.woodDark, true);
  // The back wall, boards half way up; the hay in the bays, and a loose heap.
  slab(b, [-hx, 0, -hz], [hx, 3.2, -hz + 0.1], tint(PROP.postWeathered, 0.85), true);
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 5; col++) {
      const x = -4.9 + col * 1.65 + (row % 2) * 0.4;
      slab(
        b,
        [x, row * 0.84, -3],
        [x + 1.6, row * 0.84 + 0.84, 1.5 - row * 0.3],
        row % 2 ? PROP.hayDark : PROP.hay,
        true,
      );
    }
  // Continuous eave beams and three tied rafters carry the roof onto the posts.
  for (const z of [-3, 3])
    slab(b, [-5.4, 4.0, z - 0.13], [5.4, 4.25, z + 0.13], PROP.woodDark, true);
  for (const x of [-5.3, 0, 5.3]) {
    beam(b, [x, 4.15, -3.2], [x, 6.0, 0], 0.18, 0.22, PROP.woodDark);
    beam(b, [x, 6.0, 0], [x, 4.15, 3.2], 0.18, 0.22, PROP.woodDark);
    beam(b, [x, 4.15, -3], [x, 4.15, 3], 0.18, 0.22, PROP.woodDark);
  }
  // The roof: two slopes of rusted sheet, ridge along x, patched with darker and paler panels and rib lines.
  const [ride, eave, over] = [6.1, 4.2, 0.7];
  for (const sgn of [-1, 1]) {
    const zE = sgn * (hz + over);
    for (let i = 0; i < 11; i++) {
      const [xa, xb] = [
        -hx - 0.5 + (i * (2 * hx + 1)) / 11,
        -hx - 0.5 + ((i + 1) * (2 * hx + 1)) / 11,
      ];
      const color = i % 4 === 1 ? RUST_DARK : i % 5 === 3 ? 0xb87a52 : RUST;
      const [q0, q1, q2, q3] = [
        [xa, eave, zE],
        [xb, eave, zE],
        [xb, ride, 0],
        [xa, ride, 0],
      ] as const;
      if (sgn > 0) b.quad(q0, q1, q2, q3, color);
      else b.quad(q1, q0, q3, q2, color);
      b.quad(
        sgn > 0 ? q1 : q0,
        sgn > 0 ? q0 : q1,
        sgn > 0 ? q3 : q2,
        sgn > 0 ? q2 : q3,
        tint(color, 0.6),
        0.7,
      );
    }
  }
}

/** The produce stand with a hand-lettered board on two posts in front of it: FRUIT over EGGS. */
export function fruitStand(b: PropBuilder): void {
  produceStand(b);
  const z = 2.6;
  for (const x of [-1.05, 1.05])
    slab(b, [x - 0.06, 0, z - 0.06], [x + 0.06, 2.7, z], PROP.woodDark, true);
  slab(b, [-1.25, 1.9, z], [1.25, 2.7, z + 0.05], 0xf1ead6, true);
  slab(b, [-1.25, 1.9, z], [1.25, 1.95, z + 0.055], PROP.woodDark, true);
  slab(b, [-1.25, 2.65, z], [1.25, 2.7, z + 0.055], PROP.woodDark, true);
  pixelText(b, 'FRUIT', 0, 2.25, 0.06, PROP.signRed, z + 0.06);
  pixelText(b, 'EGGS', 0, 2.0, 0.04, PROP.signGreen, z + 0.06);
}

const family = 'landmark';
export const landmarkProps: PropSpec[] = [
  { id: 'radioMast', family, budget: 900, size: [12.14, 58.4, 10.14], build: radioMast },
  { id: 'hayBarn', family, budget: 480, size: [12, 6.1, 7.8], build: hayBarn },
  { id: 'fruitStand', family, budget: 500, size: [4.2, 2.7, 4.16], build: fruitStand },
];
