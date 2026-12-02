import { Lump, tubeRings, type Ring, type V3 } from '../lump';
import { hash2 } from '../noise';
import type { TreeKind } from '../sceneryZones';
import { LOOKS, type Tint } from '../trees';

/*
 * The trees along the road, near and far: a trunk with taper and a few visible limbs, a crown of
 * overlapping rounded clumps (a lit top over a darker under-side, tinted per vertex, an uneven outline),
 * a soft shadow disc on the ground. Built like the riders' kit (smooth lofts, one indexed lump, the
 * riders' material). Modelled at the kind's own size (scale 1); the world sets the scale and yaw. The far
 * model keeps close to what the flat tree has been: a trunk and two or three coarse lumps.
 */

const mixColor = (a: number, b: number, t: number): number => {
  const at = (shift: number): number =>
    Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * t);
  return (at(16) << 16) | (at(8) << 8) | at(0);
};

const SHADOW = 0x4d4a2e;
const WHITE_WASH = 0xe6e2d4;

interface Ctx {
  readonly lump: Lump;
  readonly tint: Tint;
  readonly trunk: number;
  readonly seed: number;
  readonly near: boolean;
}

/** A tapered trunk (or limb) through points with radii: rings along it, round, a cap at the top. */
function limb(
  c: Ctx,
  points: readonly V3[],
  radii: readonly number[],
  color: number | ((y: number) => number) = c.trunk,
): void {
  const sides = c.near ? 7 : 4;
  const stops = points.map((p, i) => ({
    t: i / (points.length - 1),
    r: radii[i]!,
    color: typeof color === 'number' ? color : color(p[1]),
  }));
  // Follow a polyline as one tube per piece, so a limb can bend.
  for (let i = 0; i + 1 < points.length; i++) {
    c.lump.loft(
      tubeRings(points[i]!, points[i + 1]!, [
        { t: 0, r: stops[i]!.r, color: stops[i]!.color },
        { t: 1, r: stops[i + 1]!.r, color: stops[i + 1]!.color },
      ]),
      sides,
    );
  }
}

/**
 * A rounded clump of leaves: rings from a flat under-side to the lit top, the colour mixed from the
 * tint's shade to its light by height (per vertex), the outline pushed out and in by a hash so no two sides
 * are alike.
 */
function clump(c: Ctx, at: V3, rx: number, ry: number, k: number, wobble = 0.22): void {
  const sides = c.near ? 8 : 5;
  // [height, radius] shares: a rounded bottom, a full middle, a rounded top; the poles close it.
  const profile: readonly (readonly [number, number])[] = c.near
    ? [
        [-0.8, 0],
        [-0.72, 0.55],
        [-0.2, 0.98],
        [0.4, 0.97],
        [0.85, 0.6],
        [1, 0],
      ]
    : [
        [-0.8, 0],
        [-0.1, 1],
        [0.65, 0.78],
        [1, 0],
      ];
  const rings: Ring[] = profile.map(([y, r], i) => {
    // Under the clump it is shade; from the middle up the light comes on.
    const lit = Math.min(1, Math.max(0, (y + 0.7) / 1.5));
    const pole = r === 0;
    return {
      c: [at[0], at[1] + y * ry, at[2]],
      u: [r * rx, 0, 0],
      v: [0, 0, r * rx],
      color: mixColor(c.tint.under, c.tint.top, lit),
      shape: (a: number): readonly [number, number] => {
        const j = Math.round((a / (Math.PI * 2)) * sides);
        const w = pole ? 1 : 1 + (hash2(j, i + k * 5, c.seed) - 0.5) * wobble * 2;
        return [Math.cos(a) * w, Math.sin(a) * w];
      },
    };
  });
  c.lump.loft(rings, sides);
}

/** A flat soft shadow on the ground under the crown. */
function shadow(c: Ctx, r: number): void {
  const ring = (rad: number, y: number, color: number): Ring => ({
    c: [0, y, 0],
    u: [rad, 0, 0],
    v: [0, 0, rad],
    color,
  });
  c.lump.loft(
    [
      ring(0, 0.06, SHADOW),
      ring(r, 0.06, SHADOW),
      ring(r * 1.18, 0.05, mixColor(SHADOW, 0x7a7a4a, 0.5)),
    ],
    c.near ? 10 : 6,
  );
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
function trunkAndLimbs(
  c: Ctx,
  base: number,
  height: number,
  lean: V3,
  limbs: readonly V3[],
  paint?: (y: number) => number,
): void {
  const top: V3 = [lean[0], height, lean[2]];
  const mid: V3 = [lean[0] * 0.4, height * 0.55, lean[2] * 0.4];
  limb(c, [[0, 0, 0], mid, top], [base, base * 0.78, base * 0.58], paint ?? c.trunk);
  if (c.near) {
    limbs.forEach((tip, i) => {
      const from: V3 = [mid[0] * 0.8, height * (0.62 + 0.12 * i), mid[2] * 0.8];
      limb(c, [from, tip], [base * 0.42, base * 0.2]);
    });
  }
}

/** The lump of one kind of tree at its own size, a near model or a far one. `seed` makes the same kind different. */
export function treeLump(kind: TreeKind, variant: 0 | 1, seed: number, near = true): Lump {
  const lump = new Lump();
  const look = LOOKS[kind];
  const c: Ctx = { lump, tint: look.tints[variant], trunk: look.trunk, seed, near };
  switch (kind) {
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
      crown(c, [0, 6.3, 0], 4.4, 2.9, near ? 7 : 3, 3.6);
      shadow(c, 7.2);
      break;
    case 'foothillOak':
      // Small and open: a tall thin trunk, four small flat clumps with gaps between.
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
      crown(c, [0, 5, 0], 2.3, 1.2, near ? 5 : 3, 2.1);
      shadow(c, 4);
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
        (y) => (y < 0.75 ? WHITE_WASH : c.trunk),
      );
      crown(c, [0, 3.5, 0], 2.5, 1.7, near ? 5 : 3, 2.0);
      shadow(c, 3.6);
      break;
    case 'almond':
      trunkAndLimbs(c, 0.22, 2, [0, 0, 0], [[1, 2.9, 0.4]], (y) =>
        y < 0.7 ? WHITE_WASH : c.trunk,
      );
      crown(c, [0, 3, 0], 1.6, 1.5, near ? 5 : 3, 1.2);
      shadow(c, 2.6);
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
      if (near) {
        clump(c, [1.4, 5.5, 0.5], 1.1, 0.9, 1, 0.35);
        clump(c, [-0.9, 6.3, -0.5], 1.0, 0.8, 2, 0.35);
        clump(c, [0.2, 6.6, 0.9], 0.9, 0.7, 3, 0.35);
      }
      shadow(c, 2.6);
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
      if (near) {
        clump(c, [-0.9, 8.4, 0.7], 1.6, 1.8, 2);
        clump(c, [0.9, 8.6, -0.7], 1.6, 1.8, 3);
        clump(c, [0, 12, 0], 1.3, 1.9, 4);
        clump(c, [0.6, 5.8, 0.9], 1.3, 1.3, 5);
      }
      shadow(c, 3.4);
      break;
    case 'windbreak':
      // A tall dark spindle: stacked clumps narrowing to a point.
      trunkAndLimbs(c, 0.3, 3.2, [0, 0, 0], []);
      for (const [y, r, h] of near
        ? ([
            [5, 1.5, 2.2],
            [7.5, 1.35, 2.3],
            [10, 1.05, 2.2],
            [12.3, 0.7, 1.9],
          ] as const)
        : ([
            [6, 1.5, 3.4],
            [10, 0.9, 3.4],
          ] as const)) {
        clump(c, [0, y, 0], r, h, Math.round(y), 0.12);
      }
      shadow(c, 2.4);
      break;
    case 'silverSnag':
    case 'burntSnag': {
      // A dead trunk with broken limb stubs and a splintered top.
      const h = kind === 'silverSnag' ? 7 : 5.5;
      const r = kind === 'silverSnag' ? 0.35 : 0.45;
      limb(
        c,
        [
          [0, 0, 0],
          [0.1, h * 0.55, 0],
          [0.2, h, 0.05],
        ],
        [r, r * 0.72, r * 0.3],
      );
      if (near) {
        limb(
          c,
          [
            [0.1, h * 0.6, 0],
            [0.9, h * 0.7, 0.2],
          ],
          [r * 0.3, r * 0.12],
        );
        limb(
          c,
          [
            [0.15, h * 0.75, 0],
            [-0.6, h * 0.82, -0.2],
          ],
          [r * 0.26, r * 0.1],
        );
        limb(
          c,
          [
            [0.18, h * 0.88, 0.02],
            [0.5, h * 0.98, 0.3],
          ],
          [r * 0.2, r * 0.07],
        );
      }
      shadow(c, 1.6);
      break;
    }
    case 'scrub':
      clump(c, [0, 0.7, 0], 1.4, 0.85, 0, 0.3);
      break;
  }
  return lump;
}
