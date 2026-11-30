import { MeshBuilder, type Vec3 } from './meshBuilder';
import { hash2 } from './noise';
import type { TreeKind } from './sceneryZones';

/*
 * The tree library. Each kind is a few low-poly lumps on a short trunk, 30 to 60 triangles,
 * colored from a pale top to a dark underside. Nominal sizes are for scale 1; `scale` is the
 * range the jitter draws from.
 */

export interface TreeShape {
  /** The scale range one tree is drawn at. */
  readonly scale: readonly [number, number];
  /** Metres tall over that range (the shape's own height times the scale). */
  readonly height: readonly [number, number];
  /** Radius of the crown at scale 1, metres: how far leaves reach from the trunk. */
  readonly crown: number;
}

export const TREE_SHAPES: Readonly<Record<TreeKind, TreeShape>> = {
  orchard: { scale: [0.95, 1.1], height: [5.0, 5.85], crown: 3.4 },
  almond: { scale: [0.95, 1.1], height: [4.55, 5.3], crown: 2.2 },
  valleyOak: { scale: [0.97, 1.45], height: [10.3, 15.4], crown: 7.5 },
  foothillOak: { scale: [1.0, 1.4], height: [6.4, 9.0], crown: 4.5 },
  grayPine: { scale: [0.8, 1.2], height: [8.05, 12.1], crown: 2.3 },
  riparian: { scale: [0.8, 1.1], height: [12, 16.5], crown: 2.5 },
  windbreak: { scale: [0.85, 1.15], height: [11.9, 16.1], crown: 1.8 },
};

interface Tint {
  readonly top: number;
  readonly under: number;
}
interface Look {
  readonly trunk: number;
  readonly tints: readonly [Tint, Tint];
}

const LOOKS: Readonly<Record<TreeKind, Look>> = {
  // Walnut: a wide round crown, lit green over a shaded olive underside, on a short pale trunk.
  orchard: {
    trunk: 0x9a8b74,
    tints: [
      { top: 0x6a8a3c, under: 0x3a402e },
      { top: 0x5b7a34, under: 0x353a2a },
    ],
  },
  almond: {
    trunk: 0x7d6c55,
    tints: [
      { top: 0x88a458, under: 0x4d6130 },
      { top: 0x7a9650, under: 0x44572c },
    ],
  },
  // Gray pine: thin and wispy, silver-blue.
  grayPine: {
    trunk: 0x6b6558,
    tints: [
      { top: 0x9fb2a8, under: 0x5f7370 },
      { top: 0x8ea29a, under: 0x566a68 },
    ],
  },
  valleyOak: {
    trunk: 0x4a3622,
    tints: [
      { top: 0x56783a, under: 0x2c4420 },
      { top: 0x4a6a32, under: 0x253a1b },
    ],
  },
  foothillOak: {
    trunk: 0x5e4a34,
    tints: [
      { top: 0x8f9a66, under: 0x5a6340 },
      { top: 0x7f8c5c, under: 0x4f5838 },
    ],
  },
  riparian: {
    trunk: 0x6a5238,
    tints: [
      { top: 0x9cc254, under: 0x5f8636 },
      { top: 0x8ab34a, under: 0x54782f },
    ],
  },
  windbreak: {
    trunk: 0x4a3a28,
    tints: [
      { top: 0x3d5c30, under: 0x1f321a },
      { top: 0x335128, under: 0x1a2c16 },
    ],
  },
};

const channel = (hex: number, shift: number): number => (hex >> shift) & 0xff;
function mix(a: number, b: number, t: number): number {
  const at = (shift: number): number =>
    Math.round(channel(a, shift) + (channel(b, shift) - channel(a, shift)) * t);
  return (at(16) << 16) | (at(8) << 8) | at(0);
}

/** A ring of a lump's profile: height and radius, as shares of the lump's own half-height and radius. */
type Ring = readonly [y: number, r: number];

interface Lump {
  /** Centre, relative to the tree's base, at scale 1. */
  readonly at: Vec3;
  readonly rx: number;
  readonly ry: number;
  readonly sides: number;
  /** Two rings, bottom to top; the poles sit at -0.8 and +1 of the half-height. */
  readonly rings: readonly [Ring, Ring];
  /** How ragged the rings are, 0 to 1. */
  readonly wobble: number;
}

const ROUND: readonly [Ring, Ring] = [
  [-0.3, 1],
  [0.45, 0.88],
];
const COLUMN: readonly [Ring, Ring] = [
  [-0.2, 1],
  [0.5, 0.86],
];
const SPINDLE: readonly [Ring, Ring] = [
  [-0.35, 1],
  [0.45, 0.62],
];

const lump = (
  at: Vec3,
  rx: number,
  ry: number,
  sides: number,
  rings = ROUND,
  wobble = 0.25,
): Lump => ({ at, rx, ry, sides, rings, wobble });

interface Plan {
  /** A trunk running to a point inside the crown: radius at the foot, height. */
  readonly trunk: readonly [radius: number, height: number, sides: number];
  readonly lumps: readonly Lump[];
}

const PLANS: Readonly<Record<TreeKind, Plan>> = {
  // Round, slightly flattened crown on a short trunk.
  // A walnut: round, wide and a little flattened, on a short stout trunk.
  orchard: { trunk: [0.35, 2.4, 4], lumps: [lump([0, 3.4, 0], 3, 1.9, 7, ROUND, 0.12)] },
  // An almond: smaller and more upright than the walnut.
  almond: { trunk: [0.22, 2, 4], lumps: [lump([0, 2.9, 0], 1.8, 1.9, 7, ROUND, 0.12)] },
  // A gray pine: a bare tall trunk, a thin tuft on top, a side tuft below.
  grayPine: {
    trunk: [0.3, 6, 4],
    lumps: [
      lump([0, 7.5, 0], 1.6, 2.6, 5, COLUMN, 0.4),
      lump([0.9, 5.2, 0.4], 1.1, 1.2, 4, ROUND, 0.4),
    ],
  },
  // Broad, irregular, wider than tall: one big lump and two off to the sides.
  valleyOak: {
    trunk: [0.9, 3.8, 4],
    lumps: [
      lump([0, 6.4, 0], 6.2, 4.2, 6),
      lump([3.4, 5.2, 1.5], 3.8, 2.8, 4),
      lump([-3.2, 5.4, -1.8], 3.6, 2.8, 4),
    ],
  },
  // Small and open: a tall trunk, a thin crown, a second tuft to one side and a gap beneath.
  foothillOak: {
    trunk: [0.4, 4.4, 5],
    lumps: [
      lump([0, 5, 0], 3, 1.4, 5, ROUND, 0.35),
      lump([1.8, 4.4, 0.8], 2, 1, 4, ROUND, 0.35),
      lump([-1.7, 4.2, -0.9], 1.7, 0.9, 4, ROUND, 0.35),
    ],
  },
  // Tall narrow light column on a short trunk, for creek lines.
  riparian: { trunk: [0.35, 4.6, 4], lumps: [lump([0, 9, 0], 2.2, 6, 7, COLUMN, 0.3)] },
  // Tall slim dark spindle for rows.
  windbreak: { trunk: [0.3, 3.2, 4], lumps: [lump([0, 7.5, 0], 1.5, 6.5, 7, SPINDLE, 0.12)] },
};

/** One lump: two rings and two poles, `4 * sides` triangles, colored pale at the top to dark below. */
function addLump(
  b: MeshBuilder,
  l: Lump,
  origin: Vec3,
  scale: number,
  yaw: number,
  tint: Tint,
  seed: number,
): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const cx = origin[0] + (l.at[0] * cos + l.at[2] * sin) * scale;
  const cz = origin[2] + (-l.at[0] * sin + l.at[2] * cos) * scale;
  const cy = origin[1] + l.at[1] * scale;
  const spin = yaw + Math.PI / l.sides;
  const ring = (k: number, i: number): Vec3 => {
    const [y, r] = l.rings[k] as Ring;
    const wob = 1 + (hash2(i, k + seed * 7, seed) - 0.5) * 2 * l.wobble * 0.5;
    const a = spin + ((i % l.sides) / l.sides) * Math.PI * 2;
    return [
      cx + Math.cos(a) * l.rx * r * wob * scale,
      cy + y * l.ry * scale,
      cz + Math.sin(a) * l.rx * r * wob * scale,
    ];
  };
  const bottom: Vec3 = [cx, cy - 0.8 * l.ry * scale, cz];
  const top: Vec3 = [cx, cy + l.ry * scale, cz];
  const paint = (p: Vec3, q: Vec3, r: Vec3): number => {
    const y = (p[1] + q[1] + r[1]) / 3;
    return mix(
      tint.under,
      tint.top,
      Math.min(1, Math.max(0, (y - bottom[1]) / (top[1] - bottom[1]))),
    );
  };
  const tri = (p: Vec3, q: Vec3, r: Vec3): void => {
    b.tri(p, q, r, paint(p, q, r));
  };
  for (let i = 0; i < l.sides; i++) {
    const j = i + 1;
    tri(ring(0, i), ring(0, j), bottom);
    const a0 = ring(0, i);
    const a1 = ring(0, j);
    const u0 = ring(1, i);
    const u1 = ring(1, j);
    tri(a1, a0, u0);
    tri(a1, u0, u1);
    tri(u1, u0, top);
  }
}

/**
 * Plants one tree with its foot at `base`. `scale` multiplies the nominal size, `yaw` turns the
 * lumps about the trunk, `variant` picks one of the kind's two tints.
 */
export function addTree(
  b: MeshBuilder,
  kind: TreeKind,
  base: Vec3,
  scale: number,
  yaw: number,
  variant: 0 | 1,
): void {
  const plan = PLANS[kind];
  const look = LOOKS[kind];
  const [radius, height, sides] = plan.trunk;
  b.cone(base, radius * scale, 0, height * scale, sides, look.trunk, yaw);
  const seed = Math.round(yaw * 1000) + kind.length;
  plan.lumps.forEach((l, k) => {
    addLump(b, l, base, scale, yaw, look.tints[variant], seed + k * 13);
  });
}

/** The scale, yaw and tint of the tree at grid place (i, j): the same place always draws the same tree. */
export function treeJitter(
  kind: TreeKind,
  i: number,
  j: number,
): { scale: number; yaw: number; variant: 0 | 1 } {
  const [lo, hi] = TREE_SHAPES[kind].scale;
  return {
    scale: lo + (hi - lo) * hash2(i, j, 41),
    yaw: hash2(i, j, 42) * Math.PI * 2,
    variant: hash2(i, j, 43) > 0.55 ? 1 : 0,
  };
}
