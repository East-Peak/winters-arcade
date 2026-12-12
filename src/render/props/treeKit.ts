import { Lump, tubeRings, type Ring, type V3 } from '../lump';
import { hash2 } from '../noise';
import type { TreeKind } from '../sceneryZones';
import { LOOKS, SPRING_LOOKS, type Tint } from '../trees';

/*
 * The trees along the road: a trunk with taper and a few visible limbs, a crown of overlapping rounded
 * clumps (a lit top over a darker under-side, tinted per vertex, an uneven outline). Built like the
 * riders' kit (smooth lofts, one indexed lump, the riders' material), at the kind's own size (scale 1);
 * the world sets the scale and yaw. The far model is the SAME tree (the same trunk, clump layout and
 * colours) with fewer sides: near and far differ only in smoothness, never in shape or colour. The shadow
 * is not here: it lies on the ground, so the world draws it where the ground is.
 */

const mixColor = (a: number, b: number, t: number): number => {
  const at = (shift: number): number =>
    Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * t);
  return (at(16) << 16) | (at(8) << 8) | at(0);
};

const WHITE_WASH = 0xe6e2d4;

interface Ctx {
  readonly lump: Lump;
  readonly tint: Tint;
  readonly trunk: number;
  readonly seed: number;
  readonly near: boolean;
  /** The cheapest model: three-ring six-sided blobs and a four-sided trunk. */
  readonly coarse?: boolean;
}

/** A tapered trunk or limb through points with radii: one tube a piece, so it can bend. */
function limb(
  c: Ctx,
  points: readonly V3[],
  radii: readonly number[],
  color = c.trunk,
  cap = false,
): void {
  const sides = c.near ? 7 : 4;
  for (let i = 0; i + 1 < points.length; i++) {
    const last = i + 2 === points.length;
    c.lump.loft(
      tubeRings(
        points[i]!,
        points[i + 1]!,
        [
          { t: 0, r: radii[i]!, color },
          { t: 1, r: radii[i + 1]!, color },
        ],
        cap && last ? { end: true } : {},
      ),
      sides,
    );
  }
}

/**
 * A rounded clump of leaves: a rounded under-side, a full middle, a rounded top, the colour mixed from the
 * tint's shade to its light by height (per vertex), the outline pushed out and in by a hash so no two sides
 * are alike. Near is 8 sided with six rings; far is 6 sided with three: the same clump, coarser.
 */
function clump(c: Ctx, at: V3, rx: number, ry: number, k: number, wobble = 0.22): void {
  const sides = c.coarse ? 6 : 8;
  const profile: readonly (readonly [number, number])[] = c.coarse
    ? [
        [-0.8, 0],
        [-0.05, 1],
        [0.95, 0],
      ]
    : c.near
      ? [
          [-0.8, 0],
          [-0.72, 0.55],
          [-0.2, 0.98],
          [0.4, 0.97],
          [0.85, 0.6],
          [1, 0],
        ]
      : [
          // Far: 8 sides, 4 rings, squashed a little, so the crown reads as one soft mass.
          [-0.8, 0],
          [-0.1, 1],
          [0.55, 0.82],
          [0.95, 0],
        ];
  const rings: Ring[] = profile.map(([y, r], i) => {
    const lit = Math.min(1, Math.max(0, (y + 0.7) / 1.5));
    const pole = r === 0;
    return {
      c: [at[0], at[1] + y * ry, at[2]],
      u: [r * rx, 0, 0],
      v: [0, 0, r * rx],
      color: mixColor(c.tint.under, c.tint.top, lit),
      shape: (a: number): readonly [number, number] => {
        const j = Math.round((a / (Math.PI * 2)) * sides);
        const w = pole
          ? 1
          : 1 + (hash2(j, k * 5 + (c.near ? i : i + 1) * 0, c.seed) - 0.5) * wobble * 2;
        return [Math.cos(a) * w, Math.sin(a) * w];
      },
    };
  });
  c.lump.loft(rings, sides);
}

/** Round clumps around a crown centre, `n` of them, each pushed out by `spread` and lifted a little. */
function crown(c: Ctx, centre: V3, rx: number, ry: number, n: number, spread: number): void {
  clump(c, centre, rx, ry, 0);
  for (let i = 1; i < n; i++) {
    const a = (i / (n - 1)) * Math.PI * 2 + hash2(i, 3, c.seed) * 0.9;
    const d = spread * (0.65 + hash2(i, 5, c.seed) * 0.5);
    const lift = (hash2(i, 7, c.seed) - 0.35) * ry * 0.8;
    clump(
      c,
      [centre[0] + Math.cos(a) * d, centre[1] + lift, centre[2] + Math.sin(a) * d],
      rx * (0.5 + hash2(i, 9, c.seed) * 0.25),
      ry * (0.55 + hash2(i, 11, c.seed) * 0.25),
      i,
    );
  }
}

/** A trunk that tapers, with a limb or two reaching into the crown. */
function trunkAndLimbs(c: Ctx, base: number, height: number, lean: V3, limbs: readonly V3[]): void {
  const top: V3 = [lean[0], height, lean[2]];
  const mid: V3 = [lean[0] * 0.4, height * 0.55, lean[2] * 0.4];
  limb(c, [[0, 0, 0], mid, top], [base, base * 0.78, base * 0.58]);
  limbs.forEach((tip, i) => {
    const from: V3 = [mid[0] * 0.8, height * (0.62 + 0.12 * i), mid[2] * 0.8];
    limb(c, [from, tip], [base * 0.42, base * 0.2]);
  });
}

/** A whitewashed band round the foot of a trunk: a clean band with a hard top edge. */
function whitewash(c: Ctx, base: number, height: number): void {
  // The trunk's radius at `height` of the way up (it tapers from `base` to 0.78 base at the middle).
  const r = (y: number): number => base * (1.04 - 0.22 * Math.min(1, y / 1.3));
  const ring = (y: number, rad: number): Ring => ({
    c: [0, y, 0],
    u: [rad, 0, 0],
    v: [0, 0, rad],
    color: WHITE_WASH,
  });
  c.lump.loft(
    [
      ring(0, 0),
      ring(0.01, r(0) * 1.03),
      ring(height, r(height) * 1.03),
      ring(height + 0.001, r(height) * 0.9),
    ],
    c.near ? 7 : 4,
  );
}

/** Tiered pointed crowns, shared by the ordinary tree-kit fallback at every distance. */
function conifer(c: Ctx): void {
  limb(
    c,
    [
      [0, 0, 0],
      [0, 14, 0],
    ],
    [0.35, 0.18],
  );
  for (const [y, radius, height] of [
    [7, 4.1, 9],
    [11.5, 3.2, 7.5],
    [15.5, 2, 4.5],
  ])
    limb(
      c,
      [
        [0, y!, 0],
        [0, y! + height!, 0],
      ],
      [radius!, 0.001],
      c.tint.top,
      true,
    );
}

/** The lump of one kind of tree at its own size, a near model or a far one. `seed` makes the same kind different. */
export function treeLump(
  kind: TreeKind,
  variant: 0 | 1,
  seed: number,
  near = true,
  spring = false,
): Lump {
  const lump = new Lump();
  const look = (spring && SPRING_LOOKS[kind]) || LOOKS[kind];
  const c: Ctx = { lump, tint: look.tints[variant], trunk: look.trunk, seed, near };
  switch (kind) {
    case 'sierraConifer':
      conifer(c);
      break;
    case 'redwood':
      limb(
        c,
        [
          [0, 0, 0],
          [0, 12, 0],
          [0, 26, 0],
        ],
        [0.85, 0.55, 0.18],
      );
      clump(c, [0, 19, 0], 3.5, 6, 0, 0.12);
      clump(c, [0, 26, 0], 2.5, 6, 1, 0.1);
      break;
    case 'valleyOak':
      // Broad and round-topped on a thick short trunk that forks; a wide spreading crown of seven clumps.
      trunkAndLimbs(
        c,
        0.9,
        3.8,
        [0.2, 0, 0],
        [
          [3, 5.2, 1.4],
          [-2.8, 5.3, -1.6],
          [0.5, 6, -2.4],
        ],
      );
      crown(c, [0, 6.3, 0], 4.4, 2.9, 7, 3.6);
      break;
    case 'foothillOak':
      // Small and open: a tall thin trunk, five small flat clumps with gaps between.
      trunkAndLimbs(
        c,
        0.4,
        4.4,
        [0.3, 0, 0.1],
        [
          [1.6, 4.5, 0.7],
          [-1.5, 4.3, -0.8],
        ],
      );
      crown(c, [0, 5, 0], 2.3, 1.2, 5, 2.1);
      break;
    case 'orchard':
      // A walnut: a short stout trunk with a whitewashed foot, a wide round crown of five clumps.
      trunkAndLimbs(
        c,
        0.35,
        2.4,
        [0, 0, 0],
        [
          [1.6, 3.2, 0.6],
          [-1.4, 3.4, -0.7],
        ],
      );
      whitewash(c, 0.35, 0.75);
      crown(c, [0, 3.5, 0], 2.5, 1.7, c.near ? 5 : 3, 2.0);
      break;
    case 'almond':
      trunkAndLimbs(c, 0.22, 2, [0, 0, 0], [[1, 2.9, 0.4]]);
      whitewash(c, 0.22, 0.7);
      crown(c, [0, 3, 0], 1.6, 1.5, c.near ? 5 : 3, 1.2);
      break;
    case 'grayPine':
      // A bare tall trunk that leans a little, thin drooping tufts of silver-blue along its top half.
      trunkAndLimbs(
        c,
        0.3,
        6,
        [0.5, 0, 0.2],
        [
          [1.2, 5.6, 0.4],
          [-1, 6.4, -0.3],
        ],
      );
      clump(c, [0.5, 7.5, 0.2], 1.5, 1.8, 0, 0.35);
      clump(c, [1.4, 5.5, 0.5], 1.1, 0.9, 1, 0.35);
      clump(c, [-0.9, 6.3, -0.5], 1.0, 0.8, 2, 0.35);
      clump(c, [0.2, 6.6, 0.9], 0.9, 0.7, 3, 0.35);
      break;
    case 'riparian':
      // A cottonwood: tall and narrow, a column of stacked rounded clumps, wide in the middle.
      trunkAndLimbs(
        c,
        0.35,
        4.6,
        [0, 0, 0],
        [
          [0.7, 6.5, 0.3],
          [-0.6, 7.5, -0.3],
        ],
      );
      clump(c, [0, 7, 0], 2.2, 2.4, 0);
      clump(c, [0.2, 10, -0.1], 2.0, 2.4, 1);
      clump(c, [-0.9, 8.4, 0.7], 1.6, 1.8, 2);
      clump(c, [0.9, 8.6, -0.7], 1.6, 1.8, 3);
      clump(c, [0, 12, 0], 1.3, 1.9, 4);
      clump(c, [0.6, 5.8, 0.9], 1.3, 1.3, 5);
      break;
    case 'windbreak':
      // A tall dark spindle: stacked clumps narrowing to a point.
      trunkAndLimbs(c, 0.3, 3.2, [0, 0, 0], []);
      for (const [y, r, h] of [
        [5, 1.5, 2.2],
        [7.5, 1.35, 2.3],
        [10, 1.05, 2.2],
        [12.3, 0.7, 1.9],
      ] as const) {
        clump(c, [0, y, 0], r, h, Math.round(y), 0.12);
      }
      break;
    case 'silverSnag':
    case 'burntSnag': {
      // A dead trunk: six broken limbs of different lengths, jagged tips, and a split top.
      const h = kind === 'silverSnag' ? 7 : 5.5;
      const r = kind === 'silverSnag' ? 0.35 : 0.45;
      limb(
        c,
        [
          [0, 0, 0],
          [0.08, h * 0.35, 0],
          [0.12, h * 0.7, 0.03],
          [0.18, h * 0.92, 0.05],
        ],
        [r, r * 0.8, r * 0.6, r * 0.42],
      );
      const stubs: readonly [number, number, number, number, number][] = [
        // height share, direction x, z, length, thickness share
        [0.3, 1, 0.2, 1.1, 0.34],
        [0.42, -1, -0.3, 0.7, 0.3],
        [0.55, 0.8, -0.9, 1.5, 0.3],
        [0.66, -0.9, 0.7, 0.9, 0.26],
        [0.76, 0.5, 1, 0.55, 0.24],
        [0.84, -0.2, -1, 1.1, 0.22],
      ];
      for (const [t, dx, dz, len, th] of stubs) {
        const y = h * t;
        const n = Math.hypot(dx, dz);
        limb(
          c,
          [
            [0.1, y, 0],
            [0.1 + (dx / n) * len, y + len * 0.35, (dz / n) * len],
          ],
          [r * th, r * th * 0.4],
          c.trunk,
          true,
        );
      }
      // The split top: two prongs of different heights.
      limb(
        c,
        [
          [0.18, h * 0.92, 0.05],
          [0.5, h * 1.06, 0.15],
        ],
        [r * 0.42, r * 0.12],
        c.trunk,
        true,
      );
      limb(
        c,
        [
          [0.18, h * 0.92, 0.05],
          [-0.15, h * 1.0, -0.1],
        ],
        [r * 0.38, r * 0.1],
        c.trunk,
        true,
      );
      break;
    }
    case 'scrub':
      clump(c, [0, 0.7, 0], 1.4, 0.85, 0, 0.3);
      break;
  }
  return lump;
}

/**
 * The cheapest tree, for the far distance: a four-sided trunk and one or two big coarse blobs of the crown's
 * own colours and size, a few dozen triangles. It stands where the tree does and is as tall and as wide.
 */
export function treeDistantLump(
  kind: TreeKind,
  variant: 0 | 1,
  seed: number,
  spring = false,
): Lump {
  const lump = new Lump();
  const look = (spring && SPRING_LOOKS[kind]) || LOOKS[kind];
  const c: Ctx = {
    lump,
    tint: look.tints[variant],
    trunk: look.trunk,
    seed,
    near: false,
    coarse: true,
  };
  const trunk = (h: number, r: number): void =>
    limb(
      c,
      [
        [0, 0, 0],
        [0, h, 0],
      ],
      [r, r * 0.6],
    );
  switch (kind) {
    case 'sierraConifer':
      conifer(c);
      break;
    case 'redwood':
      limb(
        c,
        [
          [0, 0, 0],
          [0, 12, 0],
          [0, 26, 0],
        ],
        [0.85, 0.55, 0.18],
      );
      clump(c, [0, 19, 0], 3.5, 6, 0, 0.12);
      clump(c, [0, 26, 0], 2.5, 6, 1, 0.1);
      break;
    case 'valleyOak':
      trunk(5, 0.8);
      clump(c, [0, 6.3, 0], 5.6, 3.2, 0);
      clump(c, [1.5, 5.6, 1.2], 3.6, 2.4, 1);
      break;
    case 'foothillOak':
      trunk(4.6, 0.4);
      clump(c, [0, 5.1, 0], 3.2, 1.6, 0);
      break;
    case 'orchard':
      trunk(2.6, 0.35);
      clump(c, [0, 3.5, 0], 3.2, 1.9, 0);
      break;
    case 'almond':
      trunk(2.2, 0.22);
      clump(c, [0, 3, 0], 2.2, 1.7, 0);
      break;
    case 'grayPine':
      trunk(6.5, 0.3);
      clump(c, [0.4, 7, 0.2], 2.0, 2.6, 0, 0.35);
      break;
    case 'riparian':
      trunk(5, 0.35);
      clump(c, [0, 8.6, 0], 2.9, 5.2, 0);
      break;
    case 'windbreak':
      trunk(3.4, 0.3);
      clump(c, [0, 8, 0], 1.7, 5.6, 0, 0.12);
      break;
    case 'silverSnag':
    case 'burntSnag':
      trunk(kind === 'silverSnag' ? 7 : 5.5, kind === 'silverSnag' ? 0.35 : 0.45);
      break;
    case 'scrub':
      clump(c, [0, 0.7, 0], 1.4, 0.85, 0, 0.3);
      break;
  }
  return lump;
}
