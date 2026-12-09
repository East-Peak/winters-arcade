import { eyewear, mustache } from './faceAccessories';
import type { GlassesStyle, FacialHair } from './riderAppearance';
import { Color, Matrix4 } from 'three';
import { blobRings, Lump, type Ring, type Stop, tubeRings, type V3 } from './lump';
import {
  shade,
  rigFor,
  RACER_STYLE,
  LIMB_RADIUS,
  thighLump as racerThigh,
  shinLump as racerShin,
  upperArmLump as racerUpperArm,
  shoeLump as racerShoe,
  type Detail,
} from './riderRound';

/*
 * The roadside person's own parts: a standing body, not the rider's folded one. Each part is built in its
 * own frame in figure meters (the rider's dial already in the numbers: the person stands in the same cast
 * as the riders, a little less of a caricature in the head) and placed at its joints by personBody.ts.
 *
 * Three rules hold the parts together close up:
 *  - every limb joint is two spheres of one radius on one centre (the end of one tube and the start of the
 *    next), so an elbow or a knee bends without a crease or a gap;
 *  - a color changes only across a hem: two rings in one place, so the edge is a line (a sleeve, a shirt
 *    hem, a sock top), never a blend;
 *  - a part that meets another (the neck in the collar, the hair on the skull) runs into it, so the
 *    surfaces cross in a clean line.
 */

/** How much of each part to draw: sides around, and whether the face and the small parts are there. */
export interface PartDetail {
  readonly torso: number;
  readonly limb: number;
  readonly head: number;
  readonly hand: number;
  /** The face, the ears, the thumbs: near only. */
  readonly features: boolean;
}

export const NEAR_PARTS: PartDetail = { torso: 10, limb: 7, head: 10, hand: 6, features: true };
export const FAR_PARTS: PartDetail = { torso: 6, limb: 4, head: 6, hand: 4, features: false };

/** The body's measures, figure meters. The torso's frame: the origin between the hip joints, -z forward. */
export const BODY = {
  /** Shoulder joints: across from the middle, and up from the hips. */
  shoulderX: 0.19,
  shoulderY: 0.4,
  shoulderZ: 0.005,
  /** The head's pivot (the skull's centre) up from the hips, and forward. */
  headY: 0.7,
  headZ: -0.012,
  /** The shared arcade head scale on the life-size skull. */
  head: RACER_STYLE.head,
  /** The top of the collar, up from the hips. */
  collarTop: 0.507,
  /** The shirt's hem, up from the hips. */
  hem: 0.07,
  upperArm: 0.31,
  forearm: 0.26,
  /** Where the wrist is along the forearm (the hand's centre is at its end). */
  wrist: 0.19,
  /** Limb radii: the deltoid (and sleeve top), the bare upper arm at the elbow, the wrist. */
  deltoid: 0.056 * RACER_STYLE.arm,
  sleeve: 0.054 * RACER_STYLE.arm,
  arm: 0.048 * RACER_STYLE.arm,
  elbow: 0.041 * RACER_STYLE.joint,
  wristR: LIMB_RADIUS.forearmWrist * RACER_STYLE.joint,
  thigh: LIMB_RADIUS.thigh * RACER_STYLE.quad,
  knee: LIMB_RADIUS.thighKnee * RACER_STYLE.joint,
  calf: LIMB_RADIUS.calf * RACER_STYLE.calf,
  ankle: LIMB_RADIUS.ankle * RACER_STYLE.joint,
  neck: 0.056,
} as const;

/**
 * One color across a hem: the outer cloth, a darker rim (the cloth's edge), then what is under it. Far,
 * the cloth simply stops: two rings in one place.
 */
function hem(
  t: number,
  outer: number,
  inner: number,
  cloth: number,
  under: number,
  d: PartDetail,
): Stop[] {
  if (!d.features)
    return [
      { t, r: outer, color: cloth },
      { t, r: outer, color: under },
    ];
  const rim = shade(cloth, 0.72);
  return [
    { t, r: outer, color: cloth },
    { t, r: outer, color: rim },
    { t, r: inner, color: rim },
    { t, r: inner, color: under },
  ];
}

/** Rings for an ellipse cross-section, a little squarer than an ellipse (a torso, not a pipe). */
function boxy(c: V3, rx: number, rz: number, color: number, p = 0.82): Ring {
  return {
    c,
    u: [rx, 0, 0],
    v: [0, 0, rz],
    color,
    shape: (a) => {
      const [cs, sn] = [Math.cos(a), Math.sin(a)];
      return [Math.sign(cs) * Math.abs(cs) ** p, Math.sign(sn) * Math.abs(sn) ** p];
    },
  };
}

export interface Clothes {
  readonly skin: number;
  readonly shirt: number;
  readonly trousers: number;
  readonly cycling?: boolean;
  readonly hoodie?: boolean;
  readonly vest?: boolean;
  readonly polo?: boolean;
}

const cyclingDetail = (d: PartDetail): Detail => ({
  sides: d.limb,
  step: d.features ? 1 : 2,
  hems: true,
  coarse: !d.features,
});
const cyclingKit = (c: Clothes) => ({ jersey: c.shirt, shorts: c.trousers, helmet: 0xeeeeee });

/**
 * The torso in its own frame: hips (in the trousers' color) to a crew neck, the shirt's hem a hard line
 * just below the waist, the collar a rib round a hole the neck rises through. Squared shoulders the arms'
 * deltoids sit on.
 */
export function torsoLump(c: Clothes, d: PartDetail, shoulders = 1): Lump {
  const lump = new Lump();
  const { shirt, trousers } = c;
  const rib = shade(shirt, 0.82);
  const H = BODY.hem;
  const near = d.features;
  const rings: Ring[] = [
    boxy([0, -0.112, 0.004], 0, 0, trousers),
    ...(near ? [boxy([0, -0.1, 0.004], 0.075, 0.06, trousers)] : []),
    ...(near ? [boxy([0, -0.065, 0.002], 0.128, 0.09, trousers)] : []),
    boxy([0, 0, 0], 0.15 * RACER_STYLE.glute, 0.12 * RACER_STYLE.glute, trousers),
    boxy([0, H, 0], 0.146, 0.13, trousers),
    // The hem: the shirt hangs over the waistband, a lip of 5 mm all round with its edge a shade darker.
    ...(near
      ? [
          boxy([0, H, 0], 0.146, 0.13, shade(shirt, 0.7)),
          boxy([0, H, 0], 0.152, 0.135, shade(shirt, 0.7)),
          boxy([0, H, 0], 0.152, 0.135, shirt),
        ]
      : [boxy([0, H, 0], 0.146, 0.13, shirt)]),
    ...(near ? [boxy([0, 0.14, -0.002], 0.144, 0.094, shirt)] : []),
    ...(near ? [boxy([0, 0.23, -0.006], 0.157, 0.102, shirt)] : []),
    boxy([0, 0.32, -0.01], 0.174, 0.11, shirt),
    boxy([0, 0.42, 0.0], 0.181, 0.094, shirt, 0.7),
    // The trapezius slopes in to the neck.
    ...(near ? [boxy([0, 0.466, 0.006], 0.138, 0.071, shirt)] : []),
    boxy([0, 0.497, 0.01], 0.084, 0.064, shirt, 1),
    // The collar: a rib standing round the neck, then the cloth turning in under it, out of sight.
    ...(near
      ? [
          boxy([0, 0.497, 0.01], 0.084, 0.064, rib, 1),
          boxy([0, 0.507, 0.008], 0.072, 0.064, rib, 1),
          boxy([0, 0.5, 0.008], 0.052, 0.05, rib, 1),
        ]
      : []),
    boxy([0, 0.47, 0.008], 0, 0, near ? rib : shirt, 1),
  ];
  // Broad shoulders widen the chest's top, from nothing at the waist to all of it at the shoulder line,
  // and none of it at the collar.
  const clamp = (x: number): number => Math.min(1, Math.max(0, x));
  const widened = rings.map((r) => {
    const y = r.c[1];
    const k = 1 + (shoulders - 1) * clamp((y - 0.2) / 0.22) * (1 - clamp((y - 0.44) / 0.05));
    return k === 1 ? r : { ...r, u: [r.u[0] * k, r.u[1], r.u[2]] as V3 };
  });
  if (c.cycling || c.hoodie) {
    // A single contrasting side panel and a full front zip on the standing kit.
    for (const r of widened)
      if (c.cycling && r.color === shirt && r.c[1] > H && r.c[1] < 0.44)
        r.color = (a) =>
          Math.cos(a) > 0.93 ? new Color(shirt).lerp(new Color(0xc6d2d9), 0.3).getHex() : shirt;
    const front = widened
      .filter((r) => r.c[1] >= H && r.c[1] <= 0.42)
      .filter((r, i, rows) => i === rows.length - 1 || r.c[1] !== rows[i + 1]!.c[1]);
    lump.patch(
      front.map((r) => [-0.0025, 0.0025].map((x) => [x, r.c[1], r.c[2] - r.v[2] - 0.001] as V3)),
      () => shade(shirt, 0.35),
      [0, 0, -1],
    );
  }
  lump.loft(widened, d.torso);
  if (c.vest) {
    // Separate cloth panels follow the shirt facets. Their own vertices keep hems,
    // reflective bands, armholes and the open neckline crisp at both LODs.
    const rows = widened.filter(
      (r, i) =>
        r.c[1] >= H &&
        r.c[1] <= 0.497 &&
        (i === widened.length - 1 || r.c[1] !== widened[i + 1]!.c[1]),
    );
    const point = (y: number, angle: number): V3 => {
      const k = Math.max(
        1,
        rows.findIndex((r) => r.c[1] >= y),
      );
      const lo = rows[k - 1]!,
        hi = rows[k]!;
      const t = (y - lo.c[1]) / (hi.c[1] - lo.c[1]);
      const sample = (r: Ring): V3 => {
        const [x, z] = r.shape!(angle);
        return [x * r.u[0] * 1.04, y + 0.008, r.c[2] + z * r.v[2] * 1.04];
      };
      const l = sample(lo),
        h = sample(hi);
      return l.map((v, i) => v + (h[i]! - v) * t) as V3;
    };
    for (let j = 0; j < d.torso; j++) {
      const a = (j * Math.PI * 2) / d.torso,
        b = ((j + 1) * Math.PI * 2) / d.torso;
      const heights = [H + 0.01, 0.19, 0.24, 0.32];
      const grid = heights.map((y) => [point(y, a), point(y, b)]);
      const frontBack = Math.abs(Math.sin((a + b) / 2)) > 0.45;
      if (frontBack) {
        grid.push([point(0.42, a), point(0.42, b)]);
        grid.push(
          [a, b].map((t) => point(0.432 + 0.034 * Math.min(1, Math.abs(Math.cos(t)) * 1.7), t)),
        );
      }
      lump.patch(grid, (row) => (row === 1 ? 0xe3e5df : 0xddea24), [Math.cos(a), 0, Math.sin(a)]);
    }
  }
  if (c.hoodie) {
    lump.loft(
      blobRings([0, 0.465, 0.075], [0.105, 0.085, 0.075], d.features ? 2 : 1, rib),
      d.features ? 8 : 4,
    );
  }
  if (c.polo) {
    for (const side of [-1, 1])
      lump.patch(
        [
          [
            [side * 0.075, 0.496, -0.054],
            [side * 0.03, 0.496, -0.062],
          ],
          [
            [side * 0.11, 0.445, -0.087],
            [side * 0.052, 0.43, -0.101],
          ],
        ],
        () => shade(shirt, 1.25),
        [0, 0, -1],
      );
    lump.patch(
      [
        [
          [-0.012, 0.43, -0.102],
          [0.012, 0.43, -0.102],
        ],
        [
          [-0.012, 0.34, -0.119],
          [0.012, 0.34, -0.119],
        ],
      ],
      () => rib,
      [0, 0, -1],
    );
  }
  // The neck: from inside the chest up into the head, through the collar.
  lump.loft(
    tubeRings(
      [0, 0.4, 0.012],
      [0, BODY.headY - 0.04, BODY.headZ + 0.008],
      [
        { t: 0, r: [BODY.neck, BODY.neck * 1.08], color: c.skin },
        { t: 1, r: [BODY.neck * 0.92, BODY.neck], color: c.skin },
      ],
    ),
    d.features ? 8 : 4,
  );
  return lump;
}

/** The skull's sections, life size (head frame: the skull's centre at the origin, -z the face). */
const SKULL: readonly (readonly [number, number, number, number])[] = [
  // y, half-width, half-depth, the centre's z
  [0.108, 0, 0, 0.004],
  [0.096, 0.048, 0.058, 0.004],
  [0.068, 0.071, 0.087, 0.002],
  [0.028, 0.078, 0.094, 0],
  [-0.014, 0.076, 0.09, -0.003],
  [-0.05, 0.068, 0.081, -0.01],
  [-0.078, 0.055, 0.066, -0.018],
  [-0.098, 0.035, 0.045, -0.026],
  [-0.108, 0, 0, -0.03],
];

/** The skull's section at height `y`: half-width, half-depth and centre z, between the table's rows. */
export function skullAt(y: number): { rx: number; rz: number; cz: number } {
  for (let i = 0; i + 1 < SKULL.length; i++) {
    const [y0, x0, z0, c0] = SKULL[i]!;
    const [y1, x1, z1, c1] = SKULL[i + 1]!;
    if (y <= y0 && y >= y1) {
      const t = (y0 - y) / (y0 - y1);
      return { rx: x0 + (x1 - x0) * t, rz: z0 + (z1 - z0) * t, cz: c0 + (c1 - c0) * t };
    }
  }
  return { rx: 0, rz: 0, cz: 0 };
}

/** A point on the face at (x, y), standing `out` off the skin (life size, head frame). */
function onFace(x: number, y: number, out = 0): V3 {
  const { rx, rz, cz } = skullAt(y);
  const k = Math.sqrt(Math.max(0, 1 - (x / Math.max(rx, 1e-6)) ** 2));
  return [x, y, cz - rz * k - out];
}

export interface Hair {
  readonly color: number;
  /** A cap in this color over the hair (its brim forward). */
  readonly cap?: number;
  /** Short (above the ears) or long (to the jaw at the back and sides). */
  readonly long?: boolean;
  readonly face?: number;
  readonly sunglasses?: boolean;
  readonly glasses?: GlassesStyle;
  readonly facialHair?: FacialHair;
  readonly frame?: number;
  readonly lens?: number;
}

export type Expression = 'calm' | 'smile';

/**
 * The head, life size in its own frame (personBody scales it by `BODY.head`): one skin-colored egg; hair
 * (or a cap) a shell over it whose edge runs into the skin, so the hairline is a line; a face of two dark
 * oval eyes, short brows, a small round nose and a mouth that smiles (wide open when he cheers); ears.
 */
export function headLump(skin: number, hair: Hair, expression: Expression, d: PartDetail): Lump {
  const lump = new Lump();
  const sides = d.head;
  const capped = hair.cap !== undefined;
  const facial = (y: number, a: number): number =>
    (hair.facialHair === 'beard' || hair.facialHair === 'stubble') &&
    y < (hair.facialHair === 'beard' ? -0.05 : -0.078) &&
    Math.sin(a) < 0.35
      ? hair.color
      : skin;
  if (!d.features) {
    // Far, the face is too small to draw: an egg, hair (or cap) over skin with a hard line at the brow.
    const at = (y: number, color: number): Ring => {
      const { rx, rz, cz } = skullAt(y);
      return {
        c: [0, y, cz],
        u: [rx, 0, 0],
        v: [0, 0, rz],
        color: color === skin ? (a) => facial(y, a) : color,
      };
    };
    const top = capped ? hair.cap! : hair.color;
    if (capped) {
      const brim: V3[][] = [
        [
          [-0.06, 0.044, -0.07],
          [0.06, 0.044, -0.07],
        ],
        [
          [-0.05, 0.038, -0.15],
          [0.05, 0.038, -0.15],
        ],
      ];
      lump.patch(brim, () => hair.cap!, [0, 1, 0]);
      lump.patch(
        brim.map((row) => row.map(([x, y, z]) => [x, y - 0.004, z] as V3)),
        () => shade(hair.cap!, 0.7),
        [0, -1, 0],
      );
    }
    return lump.loft(
      [
        at(0.108, top),
        at(0.068, top),
        at(0.03, top),
        at(0.03, skin),
        at(-0.05, skin),
        at(-0.108, skin),
      ],
      sides,
    );
  }
  lump.loft(
    SKULL.map(([y, rx, rz, cz]) => ({
      c: [0, y, cz],
      u: [rx, 0, 0],
      v: [0, 0, rz],
      color: (a) => facial(y, a),
    })),
    sides,
  );

  // The hair: the skull's own rings stood off it where there is hair, sunk into it where there is not.
  const t = 0.011;
  // Where the hair stops, by the angle round the head (sin -1 at the face, +1 at the back).
  const line = (a: number): number => {
    const s = Math.sin(a);
    return hair.long
      ? -0.03 - 0.075 * Math.max(0, s) + 0.088 * Math.max(0, -s)
      : -0.004 - 0.064 * s;
  };
  const rows = SKULL.filter(([y]) => y >= (hair.long ? -0.1 : -0.07));
  const last = rows.length - 1;
  const ring = (y: number, color: number, out: (a: number) => number, lift = 0): Ring => {
    const { rx, rz, cz } = skullAt(y);
    return {
      c: [0, y + lift, cz],
      u: [rx, 0, 0],
      v: [0, 0, rz],
      color,
      shape: (a: number): readonly [number, number] => [
        Math.cos(a) * (1 + out(a) / Math.max(rx, 1e-4)),
        Math.sin(a) * (1 + out(a) / Math.max(rz, 1e-4)),
      ],
    };
  };
  // Hair stands off the skin over the line; under it, and at the last ring, it tucks 4 mm inside.
  const hairOut =
    (y: number, i: number) =>
    (a: number): number =>
      i === last || y < line(a) - 0.004 ? -0.004 : t;
  let shell: Ring[] = rows.map(([y], i) =>
    i === 0 ? ring(y, hair.color, () => 0, t) : ring(y, hair.color, hairOut(y, i)),
  );
  if (capped) {
    // A cap over the hair: its crown stands off all round down to its band, then turns in to the
    // hair under it (a hard line), and the hair goes on down the back.
    const c = 0.015;
    const edge = 0.044;
    shell = [
      ...rows
        .filter(([y]) => y > edge)
        .map(([y], i) => (i === 0 ? ring(y, hair.cap!, () => 0, c) : ring(y, hair.cap!, () => c))),
      ring(edge, hair.cap!, () => c),
      ring(edge, hair.cap!, hairOut(edge, 1)),
      ring(edge, hair.color, hairOut(edge, 1)),
      ...rows
        .map(([y], i) => [y, i] as const)
        .filter(([y]) => y < edge)
        .map(([y, i]) => ring(y, hair.color, hairOut(y, i))),
    ];
  }
  lump.loft(shell, sides);
  if (capped) {
    // The brim: a curved peak over the brow, top and underside, 7 cm out.
    const y = 0.048;
    const arc = [-0.62, -0.31, 0, 0.31, 0.62].map((k) => Math.PI * 1.5 + k);
    const { rx, rz, cz } = skullAt(y);
    const at = (a: number, reach: number, dy: number): V3 => [
      Math.cos(a) * (rx + 0.015 + reach * Math.abs(Math.cos(a)) * 0.6),
      y + dy,
      cz + Math.sin(a) * (rz + 0.015 + reach),
    ];
    const top = [arc.map((a) => at(a, -0.004, 0)), arc.map((a) => at(a, 0.07, -0.009))];
    const under = top.map((row) => row.map((p): V3 => [p[0], p[1] - 0.006, p[2]]));
    lump.surface(top, () => hair.cap!, [0, 1, 0]);
    lump.surface(under, () => shade(hair.cap!, 0.7), [0, -1, 0]);
    lump.surface([top[1]!, under[1]!], () => shade(hair.cap!, 0.85), [0, 0, -1]);
  }

  const dark = 0x261a14;
  for (const x of [-1, 1]) {
    // The eyes: dark ovals a little taller than wide.
    // A lens facing forward (its rings stand across the face), so from the front it is an oval of eight.
    const [ex, ey, ez] = onFace(x * 0.029, 0.012, 0.001);
    lump.loft(
      [
        { c: [ex, ey, ez + 0.004], u: [0, 0, 0], v: [0, 0, 0], color: dark },
        {
          c: [ex, ey, ez],
          u: [hair.sunglasses && !hair.glasses ? 0.023 : 0.009, 0, 0],
          v: [0, hair.sunglasses && !hair.glasses ? 0.014 : 0.0045, 0],
          color: dark,
        },
        { c: [ex, ey, ez - 0.0035], u: [0, 0, 0], v: [0, 0, 0], color: dark },
      ],
      8,
    );
    // The brows: short thin strokes over the eyes, lifted toward the middle.
    const brow = shade(hair.color, 0.7);
    const stroke = (dy: number): V3[] =>
      [0.015, 0.029, 0.044].map((bx, k) =>
        onFace(
          x * bx,
          0.034 + dy + (k === 1 ? 0.002 : 0) + (hair.face ?? 0) * (k - 1) * 0.002,
          0.0012,
        ),
      );
    lump.patch([stroke(0.0026), stroke(-0.0026)], () => brow, [0, 0, -1]);
    // The ears: their top at the brows, their middle at the eyes.
    lump.loft(blobRings([x * 0.077, 0.008, 0.008], [0.011, 0.024, 0.017], 2, shade(skin, 0.94)), 4);
  }
  if (hair.glasses) {
    lump.add(eyewear(hair.glasses, hair.frame ?? 0x222222, hair.lens ?? 0, false, 1));
    lump.add(mustache(hair.facialHair ?? 'none', hair.color));
  }
  if (hair.sunglasses && !hair.glasses) {
    for (const side of [-1, 1]) {
      const xs = [side * 0.009, side * 0.052];
      lump.patch(
        [0.027, -0.003].map((y) => xs.map((x) => onFace(x, y, 0.006))),
        () => dark,
        [0, 0, -1],
      );
      lump.patch(
        [
          [
            [side * 0.052, 0.023, -0.075],
            [side * 0.052, 0.014, -0.075],
          ],
          [
            [side * 0.079, 0.023, 0.005],
            [side * 0.079, 0.014, 0.005],
          ],
        ],
        () => dark,
        [side, 0, 0],
      );
    }
    lump.patch(
      [0.018, 0.012].map((y) => [-0.01, 0.01].map((x) => onFace(x, y, 0.008))),
      () => dark,
      [0, 0, -1],
    );
  }
  // The nose: a small round bump between the eyes and the mouth.
  lump.loft(
    blobRings(
      onFace(0, -0.012, -0.006),
      [0.011 + (hair.face ?? 0) * 0.002, 0.018, 0.018],
      2,
      shade(skin, 0.95),
    ),
    5,
  );
  // The mouth: a smile, the corners up; open (a dark D) when he cheers.
  const mouth = 0x6e2720;
  const xs = [-0.026, -0.013, 0, 0.013, 0.026];
  const lift = (x: number): number =>
    (expression === 'smile' ? 0.007 : [0.003, -0.002, 0][hair.face ?? 0]!) * (x / 0.026) ** 2;
  const row = (dy: (x: number) => number): V3[] => xs.map((x) => onFace(x, -0.046 + dy(x), 0.0012));
  const lower =
    expression === 'smile'
      ? (x: number) => lift(x) - 0.016 * (1 - (x / 0.026) ** 2) - 0.0025
      : (x: number) => lift(x) - 0.003;
  lump.patch([row(lift), row(lower)], () => mouth, [0, 0, -1]);
  return lump;
}

/** A hand's shape: open and relaxed, a fist, or a fist round a bottle. */
export type HandShape = 'open' | 'clap' | 'fist';

/**
 * The upper arm in its frame (the shoulder joint at the origin, the elbow at -y): the deltoid, a short
 * sleeve to its hem, then the bare arm to a rounded elbow.
 */
export function upperArmLump(c: Clothes, d: PartDetail): Lump {
  if (c.cycling)
    return racerUpperArm(cyclingKit(c), { ...rigFor(0.5), skin: c.skin }, cyclingDetail(d));
  const B = BODY;
  return new Lump().loft(
    tubeRings(
      [0, 0, 0],
      [0, -B.upperArm, 0],
      [
        { t: 0, r: B.deltoid, color: c.shirt },
        ...(d.features ? [{ t: 0.18, r: B.sleeve + 0.002, color: c.shirt }] : []),
        ...hem(c.hoodie ? 1 : 0.48, B.sleeve, B.arm, c.shirt, c.hoodie ? c.shirt : c.skin, d),
        { t: 1, r: B.elbow, color: c.hoodie ? c.shirt : c.skin },
      ],
      // The elbow's sphere is the forearm's: this end tucks inside it.
      { start: d.features ? 'dome' : true, end: true },
    ),
    d.limb,
  );
}

/**
 * The forearm and hand in the forearm's frame (the elbow at the origin, the hand's centre at -y): the
 * hand's palm faces +x and its thumb is toward `thumb` z (+1 or -1).
 */
export function forearmLump(
  skin: number,
  shape: HandShape,
  thumb: 1 | -1,
  d: PartDetail,
  wristTurn?: Matrix4,
  sleeve?: number,
): Lump {
  const B = BODY;
  const lump = new Lump();
  lump.loft(
    tubeRings(
      [0, 0, 0],
      [0, -B.wrist, 0],
      [
        { t: 0, r: B.elbow, color: sleeve ?? skin },
        ...(sleeve !== undefined && !d.features
          ? []
          : [{ t: 0.3, r: B.elbow + 0.002, color: sleeve ?? skin }]),
        ...(sleeve === undefined ? [] : hem(0.94, B.wristR + 0.006, B.wristR, sleeve, skin, d)),
        { t: 1, r: B.wristR, color: skin },
      ],
      { start: d.features ? 'dome' : false, end: true },
    ),
    d.limb,
  );
  const h = -B.forearm;
  const wrist = wristTurn
    ? new Matrix4()
        .makeTranslation(0, -B.wrist, 0)
        .multiply(wristTurn)
        .multiply(new Matrix4().makeTranslation(0, B.wrist, 0))
    : undefined;
  const handScale = RACER_STYLE.hand;
  const ring = (y: number, rx: number, rz: number, cx = 0, cz = 0): Ring => ({
    c: [
      shape === 'clap' && rx > 0 ? 0.027 - rx * handScale : cx * handScale,
      h + (y * handScale) / 1.3,
      cz * handScale,
    ],
    shape:
      shape === 'clap'
        ? (a) => [Math.sign(Math.cos(a)) * Math.min(1, Math.abs(Math.cos(a)) * 2), Math.sin(a)]
        : (a) => [Math.cos(a), Math.sin(a)],
    u: [rx * handScale, 0, 0],
    v: [0, 0, rz * handScale],
    color: skin,
  });
  // Palm (+x) and back; the width runs along z.
  const rings =
    shape !== 'fist'
      ? [
          ring(0.075, 0, 0),
          ring(0.07, 0.022, 0.03),
          ring(0.025, 0.027, 0.046),
          ring(-0.04, 0.021, 0.045, 0.006),
          ring(-0.085, 0.013, 0.032, 0.015),
          ring(-0.094, 0, 0, 0.017),
        ]
      : [
          ring(0.07, 0, 0),
          ring(0.064, 0.024, 0.032),
          ring(0.025, 0.036, 0.047),
          ring(-0.015, 0.038, 0.049, 0.004),
          ring(-0.045, 0.031, 0.044, 0.006),
          ring(-0.058, 0, 0, 0.006),
        ];
  lump.loft(d.features ? rings : [rings[0]!, rings[2]!, rings[rings.length - 1]!], d.hand, wrist);
  if (d.features) {
    // The thumb: along the palm's edge for an open hand, across the fingers for a fist.
    const z = thumb;
    const [a, b]: [V3, V3] =
      shape !== 'fist'
        ? [
            [shape === 'clap' ? -0.01 : 0.012, h + 0.04, z * 0.036],
            [shape === 'clap' ? -0.01 : 0.03, h - 0.02, z * 0.05],
          ]
        : [
            [0.02, h + 0.03, z * 0.042],
            [0.042, h - 0.012, z * 0.012],
          ];
    lump.loft(
      tubeRings(
        [a[0] * handScale, h + ((a[1] - h) * handScale) / 1.3, a[2] * handScale],
        [b[0] * handScale, h + ((b[1] - h) * handScale) / 1.3, b[2] * handScale],
        [
          { t: 0, r: 0.014 * handScale, color: skin },
          { t: 1, r: 0.012 * handScale, color: skin },
        ],
        { start: true, end: 'dome' },
      ),
      4,
      wrist,
    );
  }
  return lump;
}

/**
 * The thigh in its frame (the hip joint at the origin, the knee at -y): long trousers to the knee, or
 * shorts with a hem on the thigh and bare skin below; a rounded knee either way.
 */
export function thighLump(c: Clothes, long: boolean, length: number, d: PartDetail): Lump {
  if (c.cycling)
    return racerThigh(
      cyclingKit(c),
      { ...rigFor(0.5), skin: c.skin, thigh: length },
      cyclingDetail(d),
      long,
    );
  const B = BODY;
  const stops: Stop[] = long
    ? [
        { t: 0, r: B.thigh + 0.006, color: c.trousers },
        { t: 0.35, r: B.thigh - 0.004, color: c.trousers },
        { t: 1, r: B.knee + 0.006, color: c.trousers },
      ]
    : [
        { t: 0, r: B.thigh + 0.008, color: c.trousers },
        ...(d.features ? [{ t: 0.3, r: B.thigh + 0.004, color: c.trousers }] : []),
        ...hem(0.8, B.thigh * 0.78, B.thigh * 0.76, c.trousers, c.skin, d),
        { t: 1, r: B.knee, color: c.skin },
      ];
  return new Lump().loft(
    // The top sits inside the pelvis; the knee's sphere is the shin's, and this end tucks inside it.
    tubeRings([0, 0, 0], [0, -length, 0], stops, { start: 'shallow', end: true }),
    d.limb,
  );
}

/**
 * The shin in its frame (the knee at the origin, the ankle at -y): trousers to a hem over the shoe, or
 * bare skin to a sock with a clean top.
 */
export function shinLump(
  c: Clothes,
  long: boolean,
  sock: number,
  length: number,
  d: PartDetail,
): Lump {
  if (c.cycling)
    return racerShin(
      { ...rigFor(0.5), skin: c.skin, shin: length },
      cyclingDetail(d),
      long ? c.trousers : undefined,
    );
  const B = BODY;
  const stops: Stop[] = long
    ? [
        { t: 0, r: B.knee + 0.006, color: c.trousers },
        { t: 0.3, r: B.calf + 0.004, color: c.trousers },
        { t: 0.92, r: B.ankle + 0.016, color: c.trousers },
        ...hem(0.98, B.ankle + 0.016, B.ankle * 0.9, c.trousers, c.trousers, d),
      ]
    : [
        { t: 0, r: B.knee, color: c.skin },
        { t: 0.3, r: B.calf, color: c.skin },
        // Far, the sock is too small to see: the shin runs into the shoe.
        ...(d.features
          ? [
              { t: 0.7, r: B.ankle + 0.003, color: c.skin },
              { t: 0.7, r: B.ankle + 0.003, color: sock },
              { t: 0.72, r: B.ankle + 0.003, color: sock },
              { t: 1, r: B.ankle + 0.002, color: sock },
            ]
          : [{ t: 1, r: B.ankle + 0.002, color: c.skin }]),
      ];
  return new Lump().loft(
    tubeRings([0, 0, 0], [0, -length, 0], stops, {
      start: d.features ? 'dome' : false,
      end: !long,
    }),
    d.limb,
  );
}

/** A sneaker's length (heel to toe), and how far the ankle is from the heel and over the sole. */
export const SHOE = {
  length: 0.25 * RACER_STYLE.shoe,
  heel: 0.058 * RACER_STYLE.shoe,
  ankle: 0.085,
  width: 0.085 * RACER_STYLE.shoe,
} as const;

/**
 * A sneaker in its frame (the ankle at the origin, the toe toward -z): a rounded toe, a heel, a pale sole
 * with a hard line where the upper meets it, the opening at the ankle.
 */
export function shoeLump(upper: number, sole: number, d: PartDetail, cycling = false): Lump {
  if (cycling)
    return racerShoe({ ...rigFor(0.5), shoe: SHOE.ankle / 0.065 }, cyclingDetail(d), upper);
  const S = SHOE;
  const lump = new Lump();
  const y0 = -S.ankle;
  const z = (k: number): number => S.heel - k * S.length;
  const ring = (k: number, bottom: number, top: number, half: number, color: number): Ring => ({
    c: [0, y0 + (bottom + top) / 2, z(k)],
    u: [half, 0, 0],
    v: [0, (top - bottom) / 2, 0],
    color,
    shape: (a) => {
      const [cs, sn] = [Math.cos(a), Math.sin(a)];
      // Flat underneath, rounded over the top.
      return [Math.sign(cs) * Math.abs(cs) ** 0.75, sn < 0 ? -(Math.abs(sn) ** 0.45) : sn];
    },
  });
  const w = S.width / 2;
  const near = d.features;
  // The upper, heel to toe, sitting on the sole.
  lump.loft(
    near
      ? [
          ring(0, 0.02, 0.06, 0, upper),
          ring(0.03, 0.018, 0.105, w * 0.75, upper),
          ring(0.22, 0.018, 0.112, w * 0.94, upper),
          ring(0.55, 0.018, 0.078, w, upper),
          ring(0.86, 0.018, 0.058, w * 0.86, upper),
          ring(0.98, 0.024, 0.046, w * 0.45, upper),
          ring(1, 0.032, 0.04, 0, upper),
        ]
      : [
          ring(0, 0.02, 0.07, 0, upper),
          ring(0.4, 0.0, 0.1, w, upper),
          ring(1, 0.02, 0.04, 0, upper),
        ],
    near ? 8 : 4,
  );
  if (near) {
    // The sole: a slab under it, a little wider, square in section, with its own hard edge.
    const slab = (k: number, half: number): Ring => ({
      c: [0, y0 + 0.012, z(k)],
      u: [half * Math.SQRT2, 0, 0],
      v: [0, 0.012 * Math.SQRT2, 0],
      color: sole,
      shape: (a) => [Math.cos(a + Math.PI / 4), Math.sin(a + Math.PI / 4)],
    });
    lump.loft(
      [
        slab(-0.008, 0),
        slab(0.01, w * 0.76),
        slab(0.45, w * 1.04),
        slab(0.95, w * 0.78),
        slab(1.008, 0),
      ],
      4,
    );
  }
  return lump;
}
