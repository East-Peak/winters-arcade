import { Color, Group, Matrix4, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { ACTOR_SCALE, blobShadow, type MotoActor } from './actors';
import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { PALETTE } from './palette';
import { at, ball, mesh, rod, rigFor, ROUND_SCALE, shade, type RoundRig } from './riderRound';

/**
 * The referee's moto in the same ring-and-ball pipeline as the round riders: smooth shading,
 * vertex colors, a few merged meshes. A big upright touring motorcycle (wide fairing with a tall
 * screen, bulky tank, engine block, hard panniers and a top box), ridden solo by a rider sitting
 * bolt upright in a hi-vis jacket and a full-face helmet. At style 0 the dimensions are real; the
 * style dial fattens it from there. Model space in meters: forward is -z, up is +y, origin on the
 * road. `ref` is the rider's helmet, which turns to glare; `beacon` flashes on the top box.
 */

/** The elbow or knee of a two-bone limb reaching from `a` to `c`, bent toward `pole`. */
function joint(a: V3, c: V3, l1: number, l2: number, pole: V3): V3 {
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const dist = Math.hypot(d[0]!, d[1]!, d[2]!);
  const dir = d.map((v) => v / dist);
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const dot = pole[0] * dir[0]! + pole[1] * dir[1]! + pole[2] * dir[2]!;
  const perp = [0, 1, 2].map((k) => pole[k]! - dot * dir[k]!);
  const len = Math.hypot(perp[0]!, perp[1]!, perp[2]!) || 1;
  return at(
    a[0] + dir[0]! * along + (perp[0]! / len) * h,
    a[1] + dir[1]! * along + (perp[1]! / len) * h,
    a[2] + dir[2]! * along + (perp[2]! / len) * h,
  );
}

const SHOULDER_JOINT = at(0.2, 1.25, 0.06);
const GRIP = at(0.45, 1.08, -0.46);
const HIP_JOINT = at(0.13, 0.9, 0.12);
const PEG = at(0.24, 0.4, 0.17);
const ANKLE_JOINT = at(0.24, 0.5, 0.14);

/** The real dimensions the tests hold the model to (meters; x is the right-hand side). */
export const MOTO = {
  wheelbase: 1.52,
  seatHeight: 0.82,
  /** Hip and shoulder joints on the center line: the back leans 81 degrees from horizontal. */
  hip: [0, 0.9, 0.12] as const,
  shoulder: [0, 1.27, 0.06] as const,
  /** The right grip and the right foot peg (mirrored for the left). */
  grip: GRIP,
  peg: PEG,
  /** Limb radii: a 10 cm upper arm in a jacket sleeve, a 17 cm thigh. */
  limbs: { upperArm: 0.05, forearm: 0.042, thigh: 0.085, shin: 0.062 },
  /** The right arm: relaxed, the elbow dropped and a little out, 30 degrees of bend. */
  arm: {
    shoulder: SHOULDER_JOINT,
    elbow: joint(SHOULDER_JOINT, GRIP, 0.33, 0.3, at(0.7, -1, 0.3)),
    hand: GRIP,
  },
  /** The right leg: the thigh forward and down, the knee bent about 90 degrees, the shin to the peg. */
  leg: {
    hip: HIP_JOINT,
    knee: joint(HIP_JOINT, ANKLE_JOINT, 0.3, 0.3, at(0.25, 0, -1)),
    ankle: ANKLE_JOINT,
  },
  /** The helmet turns at most this far (about 80 degrees) to glare. */
  glareTurn: 1.4,
  /** Mirror heads (12 by 8 cm) on 9 cm stalks, close to the bar ends. */
  mirror: { center: at(0.4, 1.22, -0.56), head: [0.12, 0.08] as const, stalk: 0.09 },
};

const BODY = 0xf2f4f6; // white: reads best against the road and is no rider's kit
const BLACK = PALETTE.motoTrim;
const ENGINE = 0x3b3c44;
const SILVER = 0xa9aeb7;
const HIVIS = 0xeeea14; // a yellower hi-vis than the lime kit
const SILVER_BAND = 0xd2d6dc;
const REFLECT_RED = 0xd8261e;
const PLATE = 0xe8e6da;
const PANTS = 0x3a3b47;
const BOOT = 0x25242b;
const HELMET = 0x30313a;
const VISOR = 0x0c0c10;
const SCREEN = 0x8da1b4;
const RIM = 0x2c2c34;
const HEADLIGHT = 0xfff3c0;
const TAIL = 0xe0201a;

const FRONT = { r: 0.3, w: 0.12, z: -MOTO.wheelbase / 2 };
const REAR = { r: 0.31, w: 0.17, z: MOTO.wheelbase / 2 };

/** One color toward another by `t`. */
function mix(a: number, b: number, t: number): number {
  const ca = new Color().setHex(a, SRGBColorSpace);
  return ca.lerp(new Color().setHex(b, SRGBColorSpace), t).getHex(SRGBColorSpace);
}

/** A fat black tire on a small dark cast rim, turned about its axle, with a solid dark face. */
function wheel(spec: { r: number; w: number; z: number }, name: string, rig: RoundRig): Group {
  const { r: R } = spec;
  const w = spec.w * rig.tire;
  const group = new Group();
  group.name = name;
  group.position.set(0, R, spec.z);
  const section = (x: number, r: number, color: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color,
  });
  const tire = new Lump();
  const rim = R - 0.15;
  tire.loft(
    [
      section(-0.4 * w, rim, RIM),
      section(-0.5 * w, R - 0.08, PALETTE.tire),
      section(-0.4 * w, R - 0.005, PALETTE.tire),
      section(0.4 * w, R - 0.005, PALETTE.tire),
      section(0.5 * w, R - 0.08, PALETTE.tire),
      section(0.4 * w, rim, RIM),
    ],
    16,
  );
  // The wheel's face: a dark disc, so it reads as a wheel from the side (no bicycle spokes).
  tire.loft(
    [
      section(-0.38 * w, 0, RIM),
      section(-0.4 * w, rim, RIM),
      section(0.4 * w, rim, RIM),
      section(0.38 * w, 0, RIM),
    ],
    12,
  );
  mesh(tire, group, 'tire', rig.style);
  return group;
}

/**
 * A box with softened edges, along z: rings across it with the ends closed by flat poles. Octagonal
 * sections, so its width and height are exact.
 */
function box(lump: Lump, c: V3, half: V3, color: number, bevel = 0.025): void {
  const [x, y, z] = c;
  const ring = (dz: number, f: number): Ring => ({
    c: at(x, y, z + dz),
    u: at(half[0] * f, 0, 0),
    v: at(0, half[1] * f, 0),
    color,
  });
  lump.loft(
    [
      ring(-half[2], 0),
      ring(-half[2], 0.8),
      ring(-half[2] + bevel, 1),
      ring(half[2] - bevel, 1),
      ring(half[2], 0.8),
      ring(half[2], 0),
    ],
    8,
  );
}

/** The engine: a boxy dark mass (crankcase, cylinder head, belly pan) filling the space between the wheels. */
function engineLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.3 * rig.style;
  box(lump, at(0, 0.47, -0.02), [0.19 * k, 0.17, 0.3], ENGINE, 0.04);
  // The cylinder head stands up under the tank, with a finned look from a darker top band.
  box(lump, at(0, 0.7, -0.2), [0.17 * k, 0.11, 0.17], shade(ENGINE, 1.15), 0.03);
  box(lump, at(0, 0.62, 0.12), [0.15 * k, 0.09, 0.15], shade(ENGINE, 0.9), 0.03);
  // The belly pan: a low dark shell from the front down tube back under the engine.
  box(lump, at(0, 0.3, -0.1), [0.2 * k, 0.065, 0.42], BLACK, 0.05);
  return lump;
}

/** Mirrors close to the bar ends: short stalks, big rounded rectangles about 12 by 8 cm. */
function mirrorsLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.2 * rig.style;
  const [cx, cy, cz] = MOTO.mirror.center;
  for (const x of [-1, 1]) {
    rod(
      lump,
      at(x * (cx - 0.05), cy - 0.08, cz),
      at(x * (cx - 0.01), cy - 0.035, cz),
      0.014,
      BLACK,
      5,
    );
    lump.loft(
      blobRings(
        at(x * cx, cy, cz),
        [(MOTO.mirror.head[0] / 2) * k, (MOTO.mirror.head[1] / 2) * k, 0.014],
        4,
        BLACK,
      ),
      10,
    );
  }
  return lump;
}

/** The bike's body: tank, seats, tank, seats, fork, swingarm, fender, exhaust, pegs, mirrors. */
function frameLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.3 * rig.style;
  const t = rig.tube * 1.3;
  // The stepped seat: the rider's, then the pillion's step.
  lump.loft(blobRings(at(0, 0.775, 0.08), [0.17 * k, 0.045, 0.3], 3, BLACK), 10);
  lump.loft(blobRings(at(0, 0.8, 0.58), [0.16 * k, 0.05, 0.2], 3, BLACK), 8);
  // Steering head and stout dark fork legs to the front axle, a front fender over the wheel.
  rod(lump, at(0, 1.02, -0.62), at(0, 0.85, -0.66), 0.05 * t, BLACK, 8);
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.13, 1.0, -0.62), at(x * 0.07, FRONT.r, FRONT.z), 0.032 * t, BLACK, 8);
    // Swingarm to the rear axle.
    rod(lump, at(x * 0.14, 0.45, 0.25), at(x * 0.11, REAR.r, REAR.z), 0.035 * t, BLACK, 8);
    // The foot pegs the boots rest on.
    rod(
      lump,
      at(x * 0.18, MOTO.peg[1], MOTO.peg[2]),
      at(x * 0.3, MOTO.peg[1], MOTO.peg[2]),
      0.012,
      SILVER,
      6,
    );
  }
  lump.loft(blobRings(at(0, 0.67, FRONT.z - 0.02), [0.075 * k, 0.035, 0.2], 3, BODY), 8);
  // The rear fender and tail under the cases.
  lump.loft(blobRings(at(0, 0.7, 0.96), [0.1, 0.05, 0.28], 3, BLACK), 8);
  // The exhaust can, low on the right.
  lump.loft(
    tubeRings(
      at(0.2, 0.3, 0.05),
      at(0.21, 0.36, 0.95),
      [
        { t: 0, r: 0.028 * t, color: shade(ENGINE, 0.8) },
        { t: 0.45, r: 0.032 * t, color: shade(ENGINE, 0.8) },
        { t: 0.52, r: 0.06 * t, color: SILVER },
        { t: 1, r: 0.06 * t, color: SILVER },
      ],
      { end: true },
    ),
    8,
  );
  return lump;
}

/**
 * The fairing, one shape in the body color: from the nose behind the headlights, wide at the screen,
 * narrowing into the tank the knees grip (0.45 wide), and dropping to the seat.
 */
function fairingLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.3 * rig.style;
  // z, half-width, half-height, center height.
  const section: [number, number, number, number][] = [
    [-0.96, 0.22, 0.13, 0.99],
    [-0.93, 0.27, 0.17, 1.0],
    [-0.74, 0.31, 0.21, 1.0],
    [-0.58, 0.28, 0.18, 0.99],
    [-0.42, 0.235, 0.15, 1.0],
    [-0.2, 0.225, 0.14, 1.0],
    [-0.04, 0.2, 0.11, 0.98],
  ];
  const ring = (z: number, rx: number, ry: number, y: number): Ring => ({
    c: at(0, y, z),
    u: at(rx * k, 0, 0),
    v: at(0, ry * (0.6 + 0.4 * k), 0),
    color: BODY,
  });
  // The nose is a flat face (a pole at the same z as its first ring) and the tank ends in a flat
  // step above the seat.
  const first = section[0]!;
  const last = section[section.length - 1]!;
  lump.loft(
    [
      ring(first[0], 0, 0, first[3]),
      ...section.map(([z, rx, ry, y]) => ring(z, rx, ry, y)),
      ring(last[0], 0, 0, last[3]),
    ],
    10,
  );
  return lump;
}

/** The tall smoked windscreen, a thin ellipsoid tipped back, reaching 1.35 m. */
function screenLump(): Lump {
  const lump = new Lump();
  const tip = new Matrix4()
    .makeTranslation(0, 1.19, -0.64)
    .multiply(new Matrix4().makeRotationX(0.35));
  // A dark frame edge just behind the clear panel, a touch larger, so the screen is outlined.
  const behind = new Matrix4().makeTranslation(0, 0, 0.012).premultiply(tip);
  lump.loft(blobRings(at(0, 0, 0), [0.235, 0.18, 0.008], 4, 0x15151a), 12, behind);
  lump.loft(blobRings(at(0, 0, 0), [0.21, 0.16, 0.012], 4, SCREEN), 12, tip);
  return lump;
}

/** The wide handlebar: 0.90 across with a grip at each end, through the steering head. */
function barsLump(): Lump {
  const lump = new Lump();
  const [gx, gy, gz] = MOTO.grip;
  rod(lump, at(-gx, gy, gz), at(gx, gy, gz), 0.016, BLACK, 6);
  for (const x of [-1, 1]) {
    // The bar sweeps back a little toward the rider at the ends.
    rod(lump, at(x * 0.18, gy + 0.02, gz - 0.04), at(x * gx, gy, gz), 0.016, BLACK, 6);
    lump.loft(
      tubeRings(at(x * (gx - 0.1), gy, gz), at(x * gx, gy, gz), [
        { t: 0, r: 0.022, color: 0x111115 },
        { t: 1, r: 0.022, color: 0x111115 },
      ]),
      8,
    );
  }
  return lump;
}

/** The lit twin headlight, the red tail light on the box and a small pale plate under it. */
function lightsLump(): Lump {
  const lump = new Lump();
  // The twin headlight panel lies flat on the nose face: two pale lamps with a dark divider.
  const zn = -0.962;
  lump.patch(
    [
      [at(-0.2, 0.93, zn), at(-0.02, 0.93, zn), at(0.02, 0.93, zn), at(0.2, 0.93, zn)],
      [at(-0.2, 1.04, zn), at(-0.02, 1.04, zn), at(0.02, 1.04, zn), at(0.2, 1.04, zn)],
    ],
    (_r, c) => (c === 1 ? 0x1b1b20 : HEADLIGHT),
    [0, 0, -1],
  );
  // One wide red tail bar on the top box's back, beneath the reflective band.
  lump.loft(blobRings(at(0, 0.885, 1.185), [0.14, 0.022, 0.014], 2, TAIL), 10);
  // The plate on the rear fender's end, facing aft.
  const zp = 1.238;
  lump.patch(
    [
      [at(-0.09, 0.62, zp), at(0.09, 0.62, zp)],
      [at(-0.09, 0.7, zp), at(0.09, 0.7, zp)],
    ],
    () => PLATE,
    [0, 0, 1],
  );
  return lump;
}

/** Two hard panniers and a low top box in the body color, with a red-and-white reflective band on the box. */
function casesLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.15 * rig.style;
  for (const x of [-1, 1]) {
    box(lump, at(x * 0.36, 0.7, 0.8), [0.09 * k, 0.175, 0.225], BODY);
  }
  // The top box sits low, so the rider's hi-vis back and helmet show above it.
  const half: V3 = [0.17 * k, 0.11, 0.18];
  box(lump, at(0, 0.95, 1.0), half, BODY);
  const zb = 1.0 + half[2] + 0.002;
  // A continuous band of eight alternating red and white blocks across the box's back.
  const w = half[0] * 0.8;
  const cols = Array.from({ length: 9 }, (_, i) => -w + (2 * w * i) / 8);
  lump.patch(
    [0.94, 1.02].map((y) => cols.map((x) => at(x, y, zb))),
    (_r, c) => (c % 2 === 0 ? REFLECT_RED : 0xf4f4f4),
    [0, 0, 1],
  );
  return lump;
}

/** The rider's static body: hi-vis jacket with silver bands, real arms to gloved fists, thick thighs, boots. */
function driverLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  const R = MOTO.limbs;
  // Toy: a hotter jacket so the rider reads from the chase camera.
  const jacket = mix(HIVIS, 0xfff200, rig.style);
  const [hx, hy, hz] = MOTO.hip;
  const [sx, sy, sz] = MOTO.shoulder;
  // The seat: pants round the hips and seat, under the jacket's hem.
  lump.loft(blobRings(at(0, hy - 0.04, hz + 0.01), [0.19 * C, 0.1, 0.15], 3, PANTS), 10);
  // Upright torso with a waist, rounded natural shoulders and two reflective bands. Radii are
  // [front-back, side to side].
  lump.loft(
    tubeRings(
      at(hx, hy, hz),
      at(sx, sy, sz),
      [
        { t: 0, r: [0.115, 0.17 * C], color: jacket },
        { t: 0.22, r: [0.105, 0.152 * C], color: jacket },
        { t: 0.46, r: [0.122, 0.178 * C], color: jacket },
        { t: 0.5, r: [0.123, 0.18 * C], color: SILVER_BAND },
        { t: 0.54, r: [0.125, 0.183 * C], color: SILVER_BAND },
        { t: 0.58, r: [0.126, 0.186 * C], color: SILVER_BAND },
        { t: 0.62, r: [0.127, 0.188 * C], color: jacket },
        { t: 0.85, r: [0.125, 0.2 * C], color: jacket },
        { t: 1, r: [0.1, 0.19 * C], color: jacket },
      ],
      { start: true, end: 'dome' },
    ),
    10,
  );
  // A plain dark rectangle patch on the jacket's back, above the bands.
  const backAt = (y: number, x: number): V3 => {
    const t = (y - hy) / (sy - hy);
    const zc = hz + (sz - hz) * t;
    const rz = 0.126;
    const rx = 0.19 * C;
    return at(x, y, zc + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) + 0.004);
  };
  const cols = [-0.1, 0, 0.1];
  lump.patch(
    [1.14, 1.22].map((y) => cols.map((x) => backAt(y, x))),
    () => 0x1a1a1f,
    [0, 0, 1],
  );
  for (const x of [-1, 1]) {
    const mirror = (p: V3): V3 => at(x * p[0], p[1], p[2]);
    const shoulder = mirror(MOTO.arm.shoulder);
    const elbow = mirror(MOTO.arm.elbow);
    const grip = mirror(MOTO.arm.hand);
    // Round shoulders, a jacket sleeve to the elbow, a dark forearm, a gloved fist on the grip.
    ball(lump, shoulder, (R.upperArm + 0.012) * L, jacket, 8, 3);
    rod(lump, shoulder, elbow, R.upperArm * L, jacket, 10);
    ball(lump, elbow, (R.upperArm - 0.002) * L, jacket, 8);
    rod(lump, elbow, grip, R.forearm * L, 0x2a2a33, 8);
    lump.loft(
      blobRings(grip, [0.054 * rig.hand, 0.05 * rig.hand, 0.062 * rig.hand], 3, 0x121216),
      8,
    );
    // Thick thighs forward and down, knees bent about 90 degrees, shins to the boots on the pegs.
    const hip = mirror(MOTO.leg.hip);
    const knee = mirror(MOTO.leg.knee);
    const ankle = mirror(MOTO.leg.ankle);
    lump.loft(
      tubeRings(hip, knee, [
        { t: 0, r: (R.thigh + 0.01) * L, color: PANTS },
        { t: 0.5, r: (R.thigh + 0.005) * L, color: PANTS },
        { t: 1, r: (R.thigh - 0.02) * L, color: PANTS },
      ]),
      10,
    );
    ball(lump, knee, (R.thigh - 0.018) * L, PANTS, 8, 3);
    lump.loft(
      tubeRings(knee, ankle, [
        { t: 0, r: (R.shin + 0.006) * L, color: PANTS },
        { t: 1, r: (R.shin - 0.012) * L, color: BOOT },
      ]),
      8,
    );
    lump.loft(
      blobRings(
        at(x * MOTO.peg[0], MOTO.peg[1] + 0.05, MOTO.peg[2] - 0.03),
        [0.06 * rig.shoe, 0.05 * rig.shoe, 0.13 * rig.shoe],
        3,
        BOOT,
      ),
      8,
    );
  }
  return lump;
}

/** The rider's helmet: a smooth round full-face shell 0.27 wide and 0.26 tall, a dark visor band across the front. */
function helmetLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const s = rig.head;
  const near = (a: number, deg: number, within: number): boolean =>
    Math.abs((((a * 180) / Math.PI - deg + 540) % 360) - 180) < within;
  // y from the chin up (centered 0.13 above the pivot), half-width, half-depth, center z.
  const shell: [number, number, number, number, boolean][] = [
    [-0.13, 0.05, 0.07, -0.06, false],
    [-0.09, 0.105, 0.125, -0.03, false],
    [-0.04, 0.133, 0.148, 0, true],
    [0.02, 0.135, 0.15, 0.005, true],
    [0.08, 0.122, 0.138, 0.01, false],
    [0.115, 0.075, 0.09, 0.012, false],
    [0.13, 0, 0, 0.012, false],
  ];
  const rings: Ring[] = shell.map(([y, rx, rz, cz, band]) => ({
    c: at(0, (y + 0.13) * s, cz * s),
    u: at(rx * s, 0, 0),
    v: at(0, 0, rz * s),
    // The visor: a dark band across the front (-z is 270 degrees).
    color: (a: number) => (band && near(a, 270, 62) ? VISOR : HELMET),
  }));
  lump.loft(rings, 12);
  return lump;
}

export function createRoundMoto(style = 0): MotoActor {
  const rig = rigFor(style);
  const root = new Group();
  const lean = new Group();
  lean.scale.setScalar(ACTOR_SCALE * ROUND_SCALE * rig.grow);
  root.add(lean);

  lean.add(wheel(FRONT, 'front wheel', rig), wheel(REAR, 'rear wheel', rig));
  mesh(frameLump(rig), lean, 'frame', rig.style);
  mesh(engineLump(rig), lean, 'engine', rig.style);
  mesh(mirrorsLump(rig), lean, 'mirrors', rig.style);
  mesh(fairingLump(rig), lean, 'fairing', rig.style);
  mesh(screenLump(), lean, 'screen', rig.style);
  mesh(barsLump(), lean, 'bars', rig.style);
  mesh(lightsLump(), lean, 'lights', rig.style);
  mesh(casesLump(rig), lean, 'cases', rig.style);
  mesh(driverLump(rig), lean, 'driver', rig.style);

  // The rider's helmet turns about the neck to glare.
  const ref = new Group();
  ref.position.set(0, 1.24, 0.04);
  mesh(helmetLump(rig), ref, 'ref', rig.style);
  lean.add(ref);

  const beacon = new MeshBasicMaterial({ color: PALETTE.beacon });
  const light = new Lump();
  light.loft(blobRings(at(0, 0, 0), [0.07, 0.07, 0.07], 3, 0xffffff), 8);
  const lamp = new Mesh(light.build(), beacon);
  lamp.position.set(0, 1.15, 1.0);
  lean.add(lamp);

  root.add(blobShadow(0.8, 1.9));
  return { root, lean, ref, beacon };
}
