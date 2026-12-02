import type { Vec3 } from '../meshBuilder';
import { PROP, SHIRTS } from './propPalette';
import { type PropBuilder, shadeOf } from './propKit';

/*
 * The one roadside person: spectators, feed-zone handlers, the crowd at the start, the finish and the
 * KOM. In the riders' round style at the Arcade dial: a rounded head in the riders' head-to-body
 * proportion (a head is about a seventh and a half of the height), a cap or hair, a rounded torso in a
 * plain shirt, tapered limbs, mitten hands, shoes. Faceted ellipsoids and tapered prisms, a couple of
 * hundred triangles: a crowd is many of these.
 */

export const PERSON_POSES = ['standing', 'armsUp', 'leaning', 'offering'] as const;
export type PersonPose = (typeof PERSON_POSES)[number];

/** Four bodies: height scale, build (width scale) and whether a cap is worn. */
export const BODY_VARIANTS: readonly { height: number; build: number; cap: boolean }[] = [
  { height: 1.0, build: 1.0, cap: false },
  { height: 1.05, build: 1.1, cap: true },
  { height: 0.95, build: 0.92, cap: false },
  { height: 1.0, build: 1.16, cap: true },
];

/** Shoulder, elbow and hand of the left arm (x < 0); the right mirrors it, except in `offering`. */
const ARMS: Record<PersonPose, [Vec3, Vec3, Vec3]> = {
  standing: [
    [-0.23, 1.4, 0],
    [-0.27, 1.12, 0.02],
    [-0.27, 0.86, 0.08],
  ],
  armsUp: [
    [-0.23, 1.4, 0],
    [-0.38, 1.7, 0],
    [-0.46, 1.98, 0],
  ],
  leaning: [
    [-0.23, 1.36, 0.26],
    [-0.25, 1.14, 0.5],
    [-0.2, 1.08, 0.62],
  ],
  // The near arm stretched out toward the road, level with the chest, the bottle in the hand.
  offering: [
    [-0.23, 1.4, 0.02],
    [-0.52, 1.38, 0.1],
    [-0.84, 1.34, 0.16],
  ],
};

/** An ellipsoid faceted into `sides` around and `lat` bands, drawn into `b` with flat shading. */
export function blob(
  b: PropBuilder,
  c: Vec3,
  r: Vec3,
  color: number,
  sides = 8,
  lat = 3,
  /** Draw only the part of it above this fraction of its height (-1 whole, 0 the upper half): a cap. */
  from = -1,
): void {
  const ring = (i: number): Vec3[] => {
    const phi = -Math.PI / 2 + (Math.PI * i) / lat;
    return Array.from({ length: sides }, (_, j): Vec3 => {
      const theta = (j / sides) * Math.PI * 2;
      return [
        c[0] + Math.cos(phi) * Math.cos(theta) * r[0],
        c[1] + Math.sin(phi) * r[1],
        c[2] + Math.cos(phi) * Math.sin(theta) * r[2],
      ];
    });
  };
  const outward = (p: Vec3, q: Vec3, s: Vec3): Vec3 => {
    const mid: Vec3 = [
      (p[0] + q[0] + s[0]) / 3,
      (p[1] + q[1] + s[1]) / 3,
      (p[2] + q[2] + s[2]) / 3,
    ];
    return [
      (mid[0] - c[0]) / (r[0] * r[0]),
      (mid[1] - c[1]) / (r[1] * r[1]),
      (mid[2] - c[2]) / (r[2] * r[2]),
    ];
  };
  const tri = (p: Vec3, q: Vec3, s: Vec3): void => {
    if (from > -1 && (p[1] + q[1] + s[1]) / 3 < c[1] + from * r[1]) return;
    const n = outward(p, q, s);
    const l = Math.hypot(...n) || 1;
    const nn: Vec3 = [n[0] / l, n[1] / l, n[2] / l];
    const cr: Vec3 = [
      (q[1] - p[1]) * (s[2] - p[2]) - (q[2] - p[2]) * (s[1] - p[1]),
      (q[2] - p[2]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[2] - p[2]),
      (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]),
    ];
    const flip = cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2] < 0;
    if (flip) b.tri(p, s, q, color, shadeOf(nn));
    else b.tri(p, q, s, color, shadeOf(nn));
  };
  const rings = Array.from({ length: lat + 1 }, (_, i) => ring(i));
  for (let i = 0; i < lat; i++) {
    const [lo, hi] = [rings[i]!, rings[i + 1]!];
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      if (i === 0) tri(lo[0]!, hi[k]!, hi[j]!);
      else if (i === lat - 1) tri(lo[j]!, lo[k]!, hi[0]!);
      else {
        tri(lo[j]!, lo[k]!, hi[k]!);
        tri(lo[j]!, hi[k]!, hi[j]!);
      }
    }
  }
}

/** A tapered limb: a six-sided prism from `a` (radius `ra`) to `b2` (radius `rb`), flat shaded. */
export function limb(
  b: PropBuilder,
  a: Vec3,
  to: Vec3,
  ra: number,
  rb: number,
  color: number,
  sides = 6,
): void {
  const axis: Vec3 = [to[0] - a[0], to[1] - a[1], to[2] - a[2]];
  const len = Math.hypot(...axis) || 1;
  const u: Vec3 = [axis[0] / len, axis[1] / len, axis[2] / len];
  // Two directions across the axis.
  const seed: Vec3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (p: Vec3, q: Vec3): Vec3 => [
    p[1] * q[2] - p[2] * q[1],
    p[2] * q[0] - p[0] * q[2],
    p[0] * q[1] - p[1] * q[0],
  ];
  const s1v = cross(u, seed);
  const sl = Math.hypot(...s1v) || 1;
  const s1: Vec3 = [s1v[0] / sl, s1v[1] / sl, s1v[2] / sl];
  const s2 = cross(u, s1);
  const around = (end: Vec3, r: number, k: number): Vec3 => {
    const t = (k / sides) * Math.PI * 2;
    return [
      end[0] + (s1[0] * Math.cos(t) + s2[0] * Math.sin(t)) * r,
      end[1] + (s1[1] * Math.cos(t) + s2[1] * Math.sin(t)) * r,
      end[2] + (s1[2] * Math.cos(t) + s2[2] * Math.sin(t)) * r,
    ];
  };
  for (let k = 0; k < sides; k++) {
    const j = (k + 1) % sides;
    const [p0, p1, p2, p3] = [
      around(a, ra, k),
      around(a, ra, j),
      around(to, rb, j),
      around(to, rb, k),
    ];
    const mid = (k + 0.5) / sides;
    const t = mid * Math.PI * 2;
    const n: Vec3 = [
      s1[0] * Math.cos(t) + s2[0] * Math.sin(t),
      s1[1] * Math.cos(t) + s2[1] * Math.sin(t),
      s1[2] * Math.cos(t) + s2[2] * Math.sin(t),
    ];
    const face = cross(
      [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
      [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]],
    );
    const flip = face[0] * n[0] + face[1] * n[1] + face[2] * n[2] < 0;
    const shade = shadeOf(n);
    if (flip) {
      b.tri(p0, p3, p2, color, shade);
      b.tri(p0, p2, p1, color, shade);
    } else {
      b.tri(p0, p1, p2, color, shade);
      b.tri(p0, p2, p3, color, shade);
    }
  }
}

/** Bottle colors: a plain team-neutral set, bright. */
export const BOTTLE_COLORS = [0xe8e4d6, 0x2f8fd8, 0xe0a812] as const;
const BOTTLE_CAP = 0x2a2d30;
const SHOE = 0x6a6f73;

/**
 * A cycling bottle standing on `base`: a body, a shoulder and a cap, 20 triangles. 18 cm tall, 6.6 cm across.
 */
export function bottle(b: PropBuilder, base: Vec3, color: number): void {
  const at = (y: number): Vec3 => [base[0], base[1] + y, base[2]];
  limb(b, at(0), at(0.12), 0.034, 0.034, color, 5);
  limb(b, at(0.12), at(0.18), 0.034, 0.015, BOTTLE_CAP, 5);
}

export interface PersonOptions {
  /** A bottle in the near hand, as an index of BOTTLE_COLORS (the `offering` pose; one is given if absent). */
  readonly bottle?: number;
}

/**
 * A person, 1.75 m tall at the middle height, facing +z, in a pose and one of the six shirt colors
 * (`shirt` indexes SHIRTS; build, height, cap, trousers, skin and hair follow it so a crowd varies).
 */
export function person(
  b: PropBuilder,
  pose: PersonPose,
  shirt: number,
  options: PersonOptions = {},
): void {
  const k = ((shirt % SHIRTS.length) + SHIRTS.length) % SHIRTS.length;
  const body = BODY_VARIANTS[k % BODY_VARIANTS.length]!;
  const top = SHIRTS[k] as number;
  const trousers = k % 2 === 0 ? PROP.jeans : PROP.shorts;
  const skin = k % 3 === 2 ? PROP.skinDark : PROP.skin;
  const hair = k % 3 === 0 ? PROP.hair : k % 3 === 1 ? 0x6b4a2c : 0xa8864f;
  const cap = SHIRTS[(k + 3) % SHIRTS.length] as number;
  const H = body.height;
  const W = body.build;
  const lean = pose === 'leaning' ? 0.22 : 0;
  const P = (x: number, y: number, z: number): Vec3 => [x * W, y * H, z];

  // Legs: tapered from the hip to the ankle, a shoe each.
  for (const x of [-0.1, 0.1]) {
    limb(b, P(x, 0.9, 0), P(x * 0.95, 0.09, 0.01), 0.075 * W, 0.045 * W, trousers);
    blob(b, P(x * 0.95, 0.045, 0.06), [0.05 * W, 0.045 * H, 0.11], SHOE, 5, 2);
  }
  // Hips and chest, rounded; leaning pitches the chest forward over the hips.
  blob(b, P(0, 0.93, 0), [0.19 * W, 0.12 * H, 0.12], trousers, 6, 2);
  blob(b, P(0, 1.24, lean * 0.5), [0.22 * W, 0.26 * H, 0.14], top, 8, 3);
  // The head: a seventh and a half of the height, as the riders' is, on a short neck.
  const dz = lean + (pose === 'leaning' ? 0.08 : 0);
  const dy = pose === 'leaning' ? -0.04 : 0;
  limb(b, P(0, 1.45, dz * 0.6), P(0, 1.53 + dy, dz), 0.045 * W, 0.04 * W, skin, 5);
  const head: Vec3 = P(0, 1.63 + dy, dz);
  blob(b, head, [0.085 * W, 0.115 * H, 0.1], skin, 8, 3);
  if (body.cap) {
    // A cap: the crown in a shirt color and a short brim ahead.
    blob(
      b,
      [head[0], head[1] + 0.02 * H, head[2] - 0.005],
      [0.093 * W, 0.115 * H, 0.108],
      cap,
      8,
      3,
      0.15,
    );
    blob(b, [head[0], head[1] + 0.03 * H, head[2] + 0.11], [0.07 * W, 0.012, 0.06], cap, 5, 2);
  } else {
    // Hair covering the crown and the back of the head.
    blob(
      b,
      [head[0], head[1] + 0.012 * H, head[2] - 0.012],
      [0.09 * W, 0.115 * H, 0.108],
      hair,
      8,
      3,
      0.2,
    );
  }
  // Arms: tapered, a mitten at the end of each.
  const [shoulder, elbow, hand] = ARMS[pose];
  for (const s of [-1, 1]) {
    // Offering: the left arm (x < 0) is stretched out; the right hangs.
    const pick =
      pose === 'offering' && s === 1 ? ARMS.standing : ([shoulder, elbow, hand] as const);
    const m = (p: Vec3): Vec3 => [s === -1 ? p[0] * W : -p[0] * W, p[1] * H, p[2]];
    const [sh, el, ha] = pick;
    limb(b, m(sh), m(el), 0.052 * W, 0.042 * W, top);
    limb(b, m(el), m(ha), 0.042 * W, 0.032 * W, skin);
    const [hx, hy, hz] = m(ha);
    blob(b, [hx, hy - 0.025, hz], [0.04, 0.05, 0.035], skin, 6, 2);
    if (pose === 'offering' && s === -1) {
      bottle(
        b,
        [hx, hy - 0.04, hz],
        BOTTLE_COLORS[(options.bottle ?? k) % BOTTLE_COLORS.length] as number,
      );
    }
  }
}
