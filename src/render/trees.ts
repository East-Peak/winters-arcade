import { MeshBuilder, type Vec3 } from './meshBuilder';
import { hash2 } from './noise';
import type { TreeKind } from './sceneryZones';

/*
 * The tree library. Each kind is a few low-poly lumps on a short trunk, colored as a lit crown
 * with a shaded lower third. Round crowns have three rings; snags and scrub are tiny. Nominal
 * sizes are for scale 1; `scale` is the range the jitter draws from.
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
  sierraConifer: { scale: [0.85, 1.25], height: [17, 25], crown: 4.4 },
  orchard: { scale: [0.95, 1.1], height: [5.0, 5.85], crown: 3.4 },
  almond: { scale: [0.95, 1.1], height: [4.55, 5.3], crown: 2.2 },
  valleyOak: { scale: [0.97, 1.45], height: [10.3, 15.4], crown: 7.5 },
  foothillOak: { scale: [1.0, 1.4], height: [6.4, 9.0], crown: 4.5 },
  redwood: { scale: [0.85, 1.2], height: [27.2, 38.4], crown: 4.3 },
  grayPine: { scale: [0.8, 1.2], height: [8.05, 12.1], crown: 2.3 },
  riparian: { scale: [0.8, 1.1], height: [12, 16.5], crown: 2.8 },
  windbreak: { scale: [0.85, 1.15], height: [11.9, 16.1], crown: 1.8 },
  silverSnag: { scale: [0.8, 1.2], height: [5.7, 8.5], crown: 1.0 },
  burntSnag: { scale: [0.8, 1.3], height: [4.4, 7.15], crown: 1.0 },
  scrub: { scale: [0.6, 0.92], height: [0.92, 1.41], crown: 1.7 },
};

/** A tree drawn wider or taller than its kind: a zone's walnuts stand 10 m tall, say. */
export interface Stretch {
  readonly width: number;
  readonly height: number;
}

export interface Tint {
  readonly top: number;
  readonly under: number;
}
export interface Look {
  readonly trunk: number;
  readonly tints: readonly [Tint, Tint];
}

const SAME: Tint = { top: 0, under: 0 };

export const LOOKS: Readonly<Record<TreeKind, Look>> = {
  sierraConifer: {
    trunk: 0x594c39,
    tints: [
      { top: 0x315b42, under: 0x182f26 },
      { top: 0x3c654d, under: 0x203c2b },
    ],
  },
  // Walnut: a wide round crown, lit green over a shaded olive lower third, on a short pale trunk.
  orchard: {
    trunk: 0x9a8b74,
    tints: [
      { top: 0x6f9440, under: 0x45522f },
      { top: 0x62883a, under: 0x3f4d2c },
    ],
  },
  almond: {
    trunk: 0x7d6c55,
    tints: [
      { top: 0x8aaa5a, under: 0x536834 },
      { top: 0x7c9c52, under: 0x485c2f },
    ],
  },
  redwood: {
    trunk: 0x49352e,
    tints: [
      { top: 0x315b48, under: 0x142b24 },
      { top: 0x3c6251, under: 0x1b322a },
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
      { top: 0x62843f, under: 0x34502a },
      { top: 0x567a3a, under: 0x2e4725 },
    ],
  },
  foothillOak: {
    trunk: 0x5e4a34,
    tints: [
      { top: 0x949f6a, under: 0x5f6844 },
      { top: 0x84915f, under: 0x535c3a },
    ],
  },
  // Cottonwood: a yellow-green crown.
  riparian: {
    trunk: 0x7a6a50,
    tints: [
      { top: 0xb4cc5c, under: 0x728f3c },
      { top: 0xa4be52, under: 0x688436 },
    ],
  },
  windbreak: {
    trunk: 0x4a3a28,
    tints: [
      { top: 0x3d5c30, under: 0x1f321a },
      { top: 0x335128, under: 0x1a2c16 },
    ],
  },
  silverSnag: { trunk: 0xc4c0b4, tints: [SAME, SAME] },
  burntSnag: { trunk: 0x2b2623, tints: [SAME, SAME] },
  // Manzanita-like scrub: dark red-green mounds.
  scrub: {
    trunk: 0x3e2f24,
    tints: [
      { top: 0x8c8646, under: 0x4a3a28 },
      { top: 0x9a6a46, under: 0x45322a },
    ],
  },
};

const channel = (hex: number, shift: number): number => (hex >> shift) & 0xff;

/** Steps in a crown's shade ramp: coarse enough that neighbouring faces share a color. */
const RAMP_STEPS = 12;
const ramps = new WeakMap<Tint, number[]>();
/** The color `step` of `RAMP_STEPS` of the way from a tint's shade to its lit top. */
function ramp(tint: Tint, step: number): number {
  let colors = ramps.get(tint);
  if (!colors) {
    colors = Array.from({ length: RAMP_STEPS + 1 }, (_, i) =>
      mix(tint.under, tint.top, i / RAMP_STEPS),
    );
    ramps.set(tint, colors);
  }
  return colors[step] as number;
}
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
  /** Rings bottom to top; the poles sit at -0.8 and +1 of the half-height. */
  readonly rings: readonly Ring[];
  /** How ragged the rings are, 0 to 1. */
  readonly wobble: number;
}

/** Three rings: a round crown, a little flattened. */
const ROUND3: readonly Ring[] = [
  [-0.4, 0.92],
  [0.15, 1],
  [0.65, 0.8],
];
const ROUND: readonly Ring[] = [
  [-0.3, 1],
  [0.45, 0.88],
];
const COLUMN: readonly Ring[] = [
  [-0.2, 1],
  [0.5, 0.86],
];
/** A cottonwood: tall, widest above the middle, rounded off at the top. */
const CLOUD_COLUMN: readonly Ring[] = [
  [-0.35, 0.85],
  [0.05, 1],
  [0.55, 0.9],
  [0.85, 0.55],
];
const SPINDLE: readonly Ring[] = [
  [-0.35, 1],
  [0.45, 0.62],
];
const MOUND: readonly Ring[] = [[0, 1]];

const lump = (
  at: Vec3,
  rx: number,
  ry: number,
  sides: number,
  rings: readonly Ring[] = ROUND,
  wobble = 0.25,
): Lump => ({ at, rx, ry, sides, rings, wobble });

/** A thin upright spike (a snag's limb): foot, radius, height, sides. */
type Spike = readonly [x: number, y: number, z: number, r: number, h: number, sides: number];

interface Plan {
  /** A trunk running to a point inside the crown: radius at the foot, height. Absent for scrub. */
  readonly trunk?: readonly [radius: number, height: number, sides: number];
  readonly lumps: readonly Lump[];
  readonly spikes?: readonly Spike[];
}

const PLANS: Readonly<Record<TreeKind, Plan>> = {
  sierraConifer: {
    trunk: [0.35, 14, 6],
    lumps: [
      lump([0, 10, 0], 4.1, 6, 7, [[-0.5, 1]], 0.12),
      lump([0, 14, 0], 3.2, 5, 7, [[-0.5, 1]], 0.12),
      lump([0, 17, 0], 2, 3, 7, [[-0.5, 1]], 0.12),
    ],
  },
  redwood: { trunk: [0.85, 24, 6], lumps: [lump([0, 22, 0], 4, 10, 7, SPINDLE, 0.1)] },
  // A walnut: round, wide and a little flattened, on a short stout trunk.
  orchard: { trunk: [0.35, 2.4, 4], lumps: [lump([0, 3.4, 0], 3, 1.9, 7, ROUND3, 0.12)] },
  // An almond: smaller and more upright than the walnut.
  almond: { trunk: [0.22, 2, 4], lumps: [lump([0, 2.9, 0], 1.8, 1.9, 7, ROUND3, 0.12)] },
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
      lump([0, 6.4, 0], 6.2, 4.2, 6, ROUND3),
      lump([3.4, 5.2, 1.5], 3.8, 2.8, 4),
      lump([-3.2, 5.4, -1.8], 3.6, 2.8, 4),
    ],
  },
  // Small and open: a tall trunk, a thin crown, a second tuft to one side and a gap beneath.
  foothillOak: {
    trunk: [0.4, 4.4, 5],
    lumps: [
      lump([0, 5, 0], 3, 1.4, 5, ROUND3, 0.35),
      lump([1.8, 4.4, 0.8], 2, 1, 4, ROUND, 0.35),
      lump([-1.7, 4.2, -0.9], 1.7, 0.9, 4, ROUND, 0.35),
    ],
  },
  // A cottonwood: tall and narrow, rounded and irregular at the top.
  riparian: { trunk: [0.35, 4.6, 4], lumps: [lump([0, 9, 0], 2.4, 6, 7, CLOUD_COLUMN, 0.35)] },
  // Tall slim dark spindle for rows.
  windbreak: { trunk: [0.3, 3.2, 4], lumps: [lump([0, 7.5, 0], 1.5, 6.5, 7, SPINDLE, 0.12)] },
  // A dead silver snag: a bare trunk with two broken limbs.
  silverSnag: {
    trunk: [0.35, 7, 5],
    lumps: [],
    spikes: [
      [0.15, 4.5, 0, 0.14, 2.6, 3],
      [-0.15, 5.5, 0.1, 0.12, 1.6, 3],
    ],
  },
  // A burnt black snag, shorter and stubbier.
  burntSnag: { trunk: [0.45, 5.5, 5], lumps: [], spikes: [[0.2, 3.5, 0, 0.16, 2, 3]] },
  // Scrub: a low mound of ten triangles.
  scrub: { lumps: [lump([0, 0.68, 0], 1.4, 0.85, 8, MOUND, 0.3)] },
};

/** One lump: rings between two poles, colored lit above and shaded only over its lower third. */
function addLump(
  b: MeshBuilder,
  l: Lump,
  origin: Vec3,
  scale: number,
  yaw: number,
  tint: Tint,
  seed: number,
  stretch: Stretch,
): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const sw = scale * stretch.width;
  const sh = scale * stretch.height;
  const cx = origin[0] + (l.at[0] * cos + l.at[2] * sin) * sw;
  const cz = origin[2] + (-l.at[0] * sin + l.at[2] * cos) * sw;
  const cy = origin[1] + l.at[1] * sh;
  const spin = yaw + Math.PI / l.sides;
  // Each ring's vertices are worked out once: a vertex is shared by up to six triangles.
  const rings: Vec3[][] = l.rings.map(([y, r], k) =>
    Array.from({ length: l.sides + 1 }, (_, i) => {
      const wob = 1 + (hash2(i % l.sides, k + seed * 7, seed) - 0.5) * 2 * l.wobble * 0.5;
      const a = spin + ((i % l.sides) / l.sides) * Math.PI * 2;
      return [
        cx + Math.cos(a) * l.rx * r * wob * sw,
        cy + y * l.ry * sh,
        cz + Math.sin(a) * l.rx * r * wob * sw,
      ] as Vec3;
    }),
  );
  const ring = (k: number, i: number): Vec3 => (rings[k] as Vec3[])[i] as Vec3;
  const bottom: Vec3 = [cx, cy - 0.8 * l.ry * sh, cz];
  const top: Vec3 = [cx, cy + l.ry * sh, cz];
  const paint = (p: Vec3, q: Vec3, r: Vec3): number => {
    const y = (p[1] + q[1] + r[1]) / 3;
    const t = (y - bottom[1]) / (top[1] - bottom[1]);
    // Shade fades out over the lower third; above it the crown is the lit color throughout.
    return ramp(tint, Math.round(Math.min(1, Math.max(0, t / 0.34)) * RAMP_STEPS));
  };
  const tri = (p: Vec3, q: Vec3, r: Vec3): void => {
    b.tri(p, q, r, paint(p, q, r));
  };
  const last = l.rings.length - 1;
  for (let i = 0; i < l.sides; i++) {
    const j = i + 1;
    tri(ring(0, i), ring(0, j), bottom);
    for (let k = 0; k < last; k++) {
      const a0 = ring(k, i);
      const a1 = ring(k, j);
      const u0 = ring(k + 1, i);
      const u1 = ring(k + 1, j);
      tri(a1, a0, u0);
      tri(a1, u0, u1);
    }
    tri(ring(last, j), ring(last, i), top);
  }
}

/**
 * Plants one tree with its foot at `base`. `scale` multiplies the nominal size, `yaw` turns the
 * lumps about the trunk, `variant` picks one of the kind's two tints, `stretch` draws it wider or
 * taller than its kind.
 */
export function addTree(
  b: MeshBuilder,
  kind: TreeKind,
  base: Vec3,
  scale: number,
  yaw: number,
  variant: 0 | 1,
  stretch: Stretch = { width: 1, height: 1 },
): void {
  const plan = PLANS[kind];
  const look = LOOKS[kind];
  const sw = scale * stretch.width;
  const sh = scale * stretch.height;
  if (plan.trunk) {
    const [radius, height, sides] = plan.trunk;
    b.cone(base, radius * sw, 0, height * sh, sides, look.trunk, yaw);
  }
  for (const [x, y, z, r, h, sides] of plan.spikes ?? []) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    b.cone(
      [base[0] + (x * cos + z * sin) * sw, base[1] + y * sh, base[2] + (-x * sin + z * cos) * sw],
      r * sw,
      0,
      h * sh,
      sides,
      look.trunk,
      yaw,
    );
  }
  const seed = Math.round(yaw * 1000) + kind.length;
  plan.lumps.forEach((l, k) => {
    addLump(b, l, base, scale, yaw, look.tints[variant], seed + k * 13, stretch);
  });
}

/**
 * The oaks in spring leaf, for a zone that asks for it (`trees.spring`): the same trees in a
 * fresher, darker green. A kind not listed looks as it always does.
 */
export const SPRING_LOOKS: Readonly<Partial<Record<TreeKind, Look>>> = {
  valleyOak: {
    trunk: 0x4a3622,
    tints: [
      { top: 0x4c8a34, under: 0x24481f },
      { top: 0x427d2e, under: 0x1f401b },
    ],
  },
  foothillOak: {
    trunk: 0x5e4a34,
    tints: [
      { top: 0x5a9640, under: 0x2f5a27 },
      { top: 0x4e8a38, under: 0x2a5023 },
    ],
  },
};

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
