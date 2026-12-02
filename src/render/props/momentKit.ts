import type { BufferGeometry } from 'three';
import { Vector3 } from 'three';
import { Lump, tubeRings, type V3 } from '../lump';
import { blob, rbox, stick } from '../vehicleKit';
import { facingZ } from './farmKit';
import { withMotion } from './motionKit';
import { PROP } from './propPalette';

/*
 * The small moments of life along the road, built from the kit: the washing on a line, a farm windmill, a dog.
 * The washing and the windmill tower stand in a tile like any prop (the washing sways on the GPU); the
 * windmill's wheel and the dog are the two small meshes that move (see moments.ts).
 */

const WOOD = PROP.woodDark;
const GALV = PROP.galvanized;
const STEEL = PROP.steelDark;

type Cloth = { x: number; w: number; h: number; color: number; shirt?: boolean };

const WASHING: readonly Cloth[] = [
  { x: -1.75, w: 1.0, h: 1.25, color: 0xf7f6f0 },
  { x: -0.75, w: 0.62, h: 0.85, color: 0x2f6fc2, shirt: true },
  { x: 0.1, w: 0.95, h: 1.2, color: 0xf7f6f0 },
  { x: 1.05, w: 0.62, h: 0.85, color: 0xd02a22, shirt: true },
  { x: 1.8, w: 0.5, h: 0.75, color: 0x2f6fc2 },
];

const LINE_Y = 1.95;

/** A garment hung from the line at `x`: a billowed double-sided cloth, with sleeves if it is a shirt. */
function garment(lump: Lump, c: Cloth, near: boolean): void {
  const rows = near ? 3 : 1;
  const cols = near ? 3 : 1;
  const grid: V3[][] = [];
  for (let r = 0; r <= rows; r++) {
    const row: V3[] = [];
    for (let k = 0; k <= cols; k++) {
      const t = k / cols;
      row.push([
        c.x - c.w / 2 + c.w * t,
        LINE_Y - 0.04 - (c.h * r) / rows,
        near ? 0.04 * Math.sin(Math.PI * t) : 0,
      ]);
    }
    grid.push(row);
  }
  lump.patch(grid, () => c.color, [0, 0, 1]);
  lump.patch(grid, () => c.color, [0, 0, -1]);
  if (c.shirt && near) {
    for (const s of [-1, 1] as const) {
      const sleeve: V3[][] = [
        [
          [c.x + s * (c.w / 2), LINE_Y - 0.04, 0],
          [c.x + s * (c.w / 2 + 0.22), LINE_Y - 0.2, 0],
        ],
        [
          [c.x + s * (c.w / 2), LINE_Y - 0.3, 0],
          [c.x + s * (c.w / 2 + 0.2), LINE_Y - 0.36, 0],
        ],
      ];
      lump.patch(sleeve, () => c.color, [0, 0, 1]);
      lump.patch(sleeve, () => c.color, [0, 0, -1]);
    }
  }
}

/** The washing line: two posts, a taut line, and five garments (sheets, shirts and a towel), swaying on the GPU. */
export function laundryLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  for (const x of [-2.5, 2.5]) {
    stick(lump, [x, 0, 0], [x, 2.05, 0], 0.045, WOOD, near ? 6 : 4);
    stick(lump, [x, 1.95, -0.3], [x, 1.95, 0.3], 0.03, WOOD, 4);
  }
  stick(lump, [-2.5, LINE_Y, 0], [2.5, LINE_Y, 0], 0.01, 0x777777, 3);
  for (const c of WASHING) garment(lump, c, near);
  return {
    build: () =>
      near
        ? withMotion(
            lump.build(),
            2,
            (v) => {
              // Cloth hangs from the line: the hem swings most, the line itself not at all.
              const hang = (LINE_Y - v.y) / 1.3;
              return hang > 0.04 && v.y > 0.4 ? new Vector3(0.02 * hang, 0, 0.16 * hang) : null;
            },
            (v) => (v.x + 3) * 1.3,
          )
        : lump.build(),
  };
}

/** The tower's top, in the windmill's own metres: where the wheel's hub is. */
export const WINDMILL_HUB: V3 = [0, 9.4, 0.7];
export const WINDMILL_WHEEL_RADIUS = 2.0;

/** A farm windmill's tower: a four-legged lattice, a platform and gearbox, the pump rod, a long tail with a vane. Faces +z. */
export function windmillTowerLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  const top = 8.6;
  const leg = (sx: number, sz: number, y: number): V3 => {
    const t = y / top;
    return [sx * (1.15 - 0.75 * t), y, sz * (1.15 - 0.75 * t)];
  };
  for (const sx of [-1, 1] as const)
    for (const sz of [-1, 1] as const)
      stick(lump, leg(sx, sz, 0), leg(sx, sz, top), 0.06, GALV, near ? 5 : 4);
  const levels = near ? [0, 2.15, 4.3, 6.45, 8.6] : [0, 4.3, 8.6];
  levels.forEach((y, i) => {
    if (i === 0) return;
    const y0 = levels[i - 1]!;
    for (const [a, b] of [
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
      stick(lump, leg(a[0], a[1], y), leg(b[0], b[1], y), 0.035, GALV, near ? 4 : 3);
      if (near) stick(lump, leg(a[0], a[1], y0), leg(b[0], b[1], y), 0.025, GALV, 3);
    }
  });
  rbox(lump, [0, top + 0.12, 0], [0.7, 0.07, 0.7], WOOD, { sides: 4, lite: true });
  rbox(lump, [0, top + 0.5, 0.1], [0.28, 0.26, 0.4], STEEL, { sides: near ? 8 : 6, bevel: 0.08 });
  // The wheel's shaft, the tail boom and the vane.
  stick(lump, [0, 9.4, 0], [0, 9.4, 0.8], 0.06, STEEL, 5);
  stick(lump, [0, top + 0.55, -0.3], [0, top + 0.6, -3.2], 0.045, STEEL, 4);
  rbox(lump, [0, 9.3, -3.4], [0.025, 0.55, 0.7], 0xb8442c, { sides: 4, lite: true });
  // The pump rod down the middle and a tank at the foot.
  stick(lump, [0, 0.3, 0], [0, top, 0], 0.03, STEEL, 3);
  if (near) {
    rbox(lump, [0, 0.25, 0], [0.18, 0.25, 0.18], STEEL, { sides: 6 });
    rbox(lump, [2.4, 0.35, 0], [1.1, 0.35, 0.5], 0x8a8f94, { sides: 6, bevel: 0.06 });
  }
  return { build: () => lump.build() };
}

/**
 * The windmill's wheel: a ring of thin curved blades on two rims around a hub, in the xy plane (the shaft along
 * z), of `WINDMILL_WHEEL_RADIUS`. It is its own mesh, turned by the scene.
 */
export function windmillWheelLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  const R = WINDMILL_WHEEL_RADIUS;
  const blades = near ? 18 : 9;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const half = (Math.PI / blades) * 0.7;
    const [c2, s2] = [Math.cos(a + half), Math.sin(a + half)];
    const grid: V3[][] = [
      [
        [c * 0.35, s * 0.35, 0],
        [c2 * 0.35, s2 * 0.35, 0.03],
      ],
      [
        [c * R, s * R, 0],
        [c2 * R, s2 * R, 0.1],
      ],
    ];
    lump.patch(grid, () => 0xf0f3f5, [0, 0, 1]);
    lump.patch(grid, () => 0xf0f3f5, [0, 0, -1]);
  }
  for (const r of near ? [R, R * 0.55] : [R]) {
    const n = near ? 16 : 8;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      stick(
        lump,
        [Math.cos(a) * r, Math.sin(a) * r, 0.02],
        [Math.cos(b) * r, Math.sin(b) * r, 0.02],
        0.03,
        GALV,
        3,
      );
    }
  }
  blob(lump, [0, 0, 0.05], [0.22, 0.22, 0.3], STEEL, near ? 8 : 6, 2);
  return { build: () => lump.build() };
}

// A border collie: black with a white chest, blaze, socks and tail tip (it reads against gold grass).
const TAN = 0x1c1c20;
const CREAM = 0xf3f1ea;
const EAR = 0x111114;

export type DogPose = 'trotA' | 'trotB' | 'sit';

/** A tapered round tube from `a` to `b` through radii (start, belly, end), smooth. */
function bodyTube(lump: Lump, a: V3, b: V3, r: [number, number, number], color: number): void {
  lump.loft(
    tubeRings(
      a,
      b,
      [
        { t: 0, r: r[0], color },
        { t: 0.4, r: r[1], color },
        { t: 0.8, r: r[1] * 0.95, color },
        { t: 1, r: r[2], color },
      ],
      { start: true, end: true },
    ),
    8,
  );
}

/** A farm dog, 0.6 m at the shoulder, in life metres, facing +z: a trotting step (two poses) or sitting. */
export function dogLump(pose: DogPose): { build(): BufferGeometry } {
  const lump = new Lump();
  const sit = pose === 'sit';
  // The trunk, as a tube from the haunch to the chest (tilted up when sitting); the neck and head up from the chest.
  const haunch: V3 = sit ? [-0.26, 0.2, 0] : [-0.3, 0.44, 0];
  const chest: V3 = sit ? [0.14, 0.52, 0] : [0.24, 0.47, 0];
  bodyTube(lump, haunch, chest, [0.13, 0.15, 0.12], TAN);
  blob(lump, [chest[0] + 0.02, chest[1] - 0.04, 0], [0.12, 0.13, 0.11], CREAM, 8, 2);
  const neckTop: V3 = sit ? [0.26, 0.74, 0] : [0.4, 0.6, 0];
  stick(lump, [chest[0], chest[1] + 0.03, 0], neckTop, 0.075, TAN, 7);
  const [hx, hy] = [neckTop[0] + 0.07, neckTop[1] + 0.02];
  blob(lump, [hx, hy, 0], [0.11, 0.095, 0.09], TAN, 8, 3);
  blob(lump, [hx + 0.11, hy - 0.035, 0], [0.085, 0.052, 0.052], CREAM, 8, 2);
  blob(lump, [hx + 0.19, hy - 0.02, 0], [0.03, 0.024, 0.03], 0x1a1a1a, 6, 2);
  for (const z of [-1, 1] as const) {
    blob(lump, [hx - 0.05, hy + 0.12, z * 0.08], [0.05, 0.13, 0.04], EAR, 6, 2);
  }
  // Legs: front pair and back pair, a diagonal step apart in the trot, tucked when sitting.
  if (sit) {
    blob(lump, [-0.24, 0.16, 0], [0.2, 0.16, 0.16], TAN, 8, 3);
    for (const z of [-1, 1] as const) {
      stick(lump, [0.16, 0.45, z * 0.08], [0.17, 0.2, z * 0.08], 0.04, TAN, 6);
      stick(lump, [0.17, 0.2, z * 0.08], [0.17, 0.02, z * 0.08], 0.042, CREAM, 6);
      stick(lump, [-0.24, 0.08, z * 0.15], [0.0, 0.03, z * 0.15], 0.045, TAN, 6);
    }
    stick(lump, [-0.42, 0.1, 0], [-0.7, 0.05, 0.08], 0.05, TAN, 5);
    stick(lump, [-0.7, 0.05, 0.08], [-0.82, 0.05, 0.1], 0.052, CREAM, 5);
  } else {
    const A = pose === 'trotA';
    for (const [x, z] of [
      [0.2, 1],
      [0.2, -1],
      [-0.24, 1],
      [-0.24, -1],
    ] as const) {
      const out = (x > 0 ? 1 : -1) * (A === z > 0 ? 1 : -1);
      const hip: V3 = [x, x > 0 ? 0.42 : 0.4, z * 0.08];
      const knee: V3 = [x + out * 0.1, 0.22, z * 0.08];
      const foot: V3 = [x + out * 0.2, out > 0 ? 0.03 : 0.08, z * 0.08];
      stick(lump, hip, knee, 0.045, TAN, 6);
      stick(lump, knee, foot, 0.036, CREAM, 6);
    }
    stick(lump, [-0.34, 0.5, 0], [-0.62, 0.78, 0], 0.055, TAN, 5);
    stick(lump, [-0.62, 0.78, 0], [-0.74, 0.92, 0], 0.058, CREAM, 5);
  }
  return facingZ(lump);
}
