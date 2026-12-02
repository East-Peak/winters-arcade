import { ACTOR_SCALE } from '../actors';
import { DEFAULT_STYLE } from '../look';
import type { Vec3 } from '../meshBuilder';
import { LIFE, LIMB_RADIUS, rigFor, ROUND_SCALE, SLEEVE_RADIUS } from '../riderRound';
import { PROP, SHIRTS } from './propPalette';
import { type PropBuilder, shadeOf } from './propKit';

/*
 * The one roadside person: spectators, feed-zone handlers, the crowd at the start, the finish and the
 * KOM. The riders' own figure standing up: every size comes from the same rig the riders are built
 * from at the Arcade dial (`rigFor(DEFAULT_STYLE)` on the rider's life-size parts), so a big head
 * (the rider's, without the helmet) sitting right on the shoulders, big hands and shoes, thick
 * limbs, a wide deep chest, a short torso and legs, the whole figure grown as the rider's is, in
 * the rider's warmed skin. Faceted ellipsoids and tapered prisms: a crowd is many of these.
 */

export const PERSON_POSES = ['standing', 'armsUp', 'leaning', 'offering'] as const;
export type PersonPose = (typeof PERSON_POSES)[number];

/** Four bodies, a little taller, shorter, slighter or broader than the rider's figure; and a cap or not. */
export const BODY_VARIANTS: readonly { height: number; build: number; cap: boolean }[] = [
  { height: 1.0, build: 1.0, cap: false },
  { height: 1.04, build: 1.06, cap: true },
  { height: 0.96, build: 0.94, cap: false },
  { height: 1.0, build: 1.08, cap: true },
];

const RIG = rigFor(DEFAULT_STYLE);
/**
 * The riders' full scale in the world (the actor scale, the round scale and the figure's own
 * grow): the person is drawn at the same size as a rider, so a head is a head.
 */
export const WORLD_SCALE = ACTOR_SCALE * ROUND_SCALE;
export const BODY_GROW = WORLD_SCALE * RIG.grow;
const G = BODY_GROW;
/** The rider's skin, warmed at the dial; the darker tone is the crowd's variety. */
const SKIN = RIG.skin;

/** Shoulder, elbow and hand of the left arm (x < 0); the right mirrors it, except in `offering`. */
const ARMS: Record<PersonPose, [Vec3, Vec3, Vec3]> = {
  standing: [
    [-0.24, 1.32, 0],
    [-0.27, 1.02, 0.03],
    [-0.27, 0.77, 0.08],
  ],
  armsUp: [
    [-0.24, 1.34, 0],
    [-0.4, 1.62, 0],
    [-0.48, 1.86, 0],
  ],
  leaning: [
    [-0.24, 1.26, 0.24],
    [-0.26, 1.04, 0.46],
    [-0.22, 0.98, 0.7],
  ],
  // The near arm bent out toward the road and forward, the bottle held up in the hand: a bigger
  // body must not reach onto the asphalt from the handler's spot.
  offering: [
    [-0.24, 1.34, 0.02],
    [-0.46, 1.2, 0.18],
    [-0.6, 1.28, 0.38],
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

/** The rider's head without the helmet: the skull and jaw egg at the dial's head size, centered on `c`. */
export function personHead(b: PropBuilder, c: Vec3, skin: number = SKIN): void {
  blob(b, c, headRadii(1), skin, 10, 4);
}

export const headRadii = (fit: number): Vec3 => [
  (LIFE.head.width / 2) * RIG.head * G * fit,
  (LIFE.head.height / 2) * RIG.head * G * fit,
  (LIFE.head.depth / 2) * RIG.head * G * fit,
];

/** The rider's hand: a sphere at the dial's hand size, centered on `c`. */
export function personHand(b: PropBuilder, c: Vec3, skin: number = SKIN): void {
  const r = LIFE.hand * RIG.hand * G;
  blob(b, c, [r, r, r], skin, 6, 2);
}

/** The rider's road shoe at the dial's shoe size, centered on `c`, toe toward +z. */
export function personShoe(b: PropBuilder, c: Vec3, color: number = SHOE): void {
  const k = RIG.shoe * G;
  blob(
    b,
    c,
    // A six-sided ring is 0.87 as long as it is wide in one direction: stretched to the true length.
    [(LIFE.shoe.width / 2) * k, (LIFE.shoe.height / 2) * k, (LIFE.shoe.length / 2) * k * 1.155],
    color,
    6,
    2,
  );
}

/** The forearm, wrist end at `to`: the rider's forearm radii at the dial's limb thickness. */
export function personForearm(b: PropBuilder, from: Vec3, to: Vec3, skin: number = SKIN): void {
  const k = RIG.limb * G;
  limb(b, from, to, LIMB_RADIUS.forearm * k, LIMB_RADIUS.forearmWrist * k, skin);
}

export interface PersonOptions {
  /** A bottle in the near hand, as an index of BOTTLE_COLORS (the `offering` pose; one is given if absent). */
  readonly bottle?: number;
}

/**
 * A person facing +z in a pose and one of the six shirt colors (`shirt` indexes SHIRTS; build,
 * height, cap, trousers, skin and hair follow it so a crowd varies). Built in the rider's figure at
 * the Arcade dial and at the riders' world scale: about 2.9 m to the top of the head.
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
  const skin = k % 3 === 2 ? PROP.skinDark : SKIN;
  const hair = k % 3 === 0 ? PROP.hair : k % 3 === 1 ? 0x6b4a2c : 0xa8864f;
  const cap = SHIRTS[(k + 3) % SHIRTS.length] as number;
  const H = body.height * G;
  const W = body.build * G;
  const lean = pose === 'leaning' ? 0.22 : 0;
  // Figure space (life size, before the grow) to the drawing: build across, height up.
  const P = (x: number, y: number, z: number): Vec3 => [x * W, y * H, z * G];
  const L = RIG.limb * G;
  const R = LIMB_RADIUS;

  // Legs: the rider's thigh down to the ankle in one taper, a big shoe each.
  for (const x of [-0.11, 0.11]) {
    limb(b, P(x, 0.89, 0), P(x, 0.09, 0), R.thigh * L, R.ankle * L * 1.3, trousers);
    personShoe(b, P(x, 0.05, 0.1));
  }
  // Hips, then a wide deep chest (the rider's chunk), pitched forward over the hips when leaning.
  blob(b, P(0, 0.93, 0), [0.19 * W, 0.1 * H, 0.108 * G], trousers, 6, 2);
  blob(b, P(0, 1.19, lean * 0.5), [0.24 * W, 0.2 * H, 0.14 * G], top, 8, 3);
  // The head sits on the shoulders: no neck to speak of.
  const dz = lean + (pose === 'leaning' ? 0.08 : 0);
  const dy = pose === 'leaning' ? -0.04 : 0;
  const head: Vec3 = P(0, 1.5 + dy, dz);
  personHead(b, head, skin);
  const [hr, hh, hd] = headRadii(1);
  if (body.cap) {
    // A cap: the crown in a shirt color and a short brim ahead.
    blob(b, [head[0], head[1] + 0.012, head[2]], [hr * 1.05, hh * 1.04, hd * 1.05], cap, 8, 3, 0.2);
    blob(
      b,
      [head[0], head[1] + hh * 0.12, head[2] + hd * 1.0],
      [hr * 0.8, 0.014, hd * 0.55],
      cap,
      4,
      2,
    );
  } else {
    // Hair covering the crown and the back of the head.
    blob(
      b,
      [head[0], head[1] + 0.008, head[2] - hd * 0.04],
      [hr * 1.04, hh * 1.03, hd * 1.04],
      hair,
      8,
      3,
      0.3,
    );
  }
  // Arms: a sleeve to the elbow, the rider's forearm to a rider's hand.
  const [shoulder, elbow, hand] = ARMS[pose];
  for (const s of [-1, 1]) {
    // Offering: the left arm (x < 0) is bent out; the right hangs.
    const pick =
      pose === 'offering' && s === 1 ? ARMS.standing : ([shoulder, elbow, hand] as const);
    const m = (p: Vec3): Vec3 => [s === -1 ? p[0] * W : -p[0] * W, p[1] * H, p[2] * G];
    const [sh, el, ha] = pick;
    limb(b, m(sh), m(el), SLEEVE_RADIUS * L, R.upperArm * L, top, 5);
    personForearm(b, m(el), m(ha), skin);
    const [hx, hy, hz] = m(ha);
    personHand(b, [hx, hy, hz], skin);
    if (pose === 'offering' && s === -1) {
      bottle(
        b,
        [hx, hy - 0.04, hz],
        BOTTLE_COLORS[(options.bottle ?? k) % BOTTLE_COLORS.length] as number,
      );
    }
  }
}

/**
 * How far the offering arm and its bottle reach to the side of the person's middle, metres, for the
 * body `shirt` picks: the hand's centre out along the arm, and the hand's own radius.
 */
export function offeringReach(shirt: number): number {
  const k = ((shirt % SHIRTS.length) + SHIRTS.length) % SHIRTS.length;
  const build = BODY_VARIANTS[k % BODY_VARIANTS.length]!.build;
  return Math.abs(ARMS.offering[2][0]) * build * G + LIFE.hand * RIG.hand * G;
}
