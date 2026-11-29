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

/** The real dimensions the tests hold the model to (meters; x is the right-hand side). */
export const MOTO = {
  wheelbase: 1.52,
  seatHeight: 0.82,
  /** Hip and shoulder joints on the center line: the back leans 81 degrees from horizontal. */
  hip: [0, 0.9, 0.16] as const,
  shoulder: [0, 1.27, 0.1] as const,
  /** The right grip and the right foot peg (mirrored for the left). */
  grip: [0.45, 1.08, -0.5] as const,
  peg: [0.24, 0.4, 0.2] as const,
};

const BODY = 0xf2f4f6; // white: reads best against the road and is no rider's kit
const BLACK = PALETTE.motoTrim;
const ENGINE = 0x3b3c44;
const SILVER = 0xa9aeb7;
const HIVIS = 0xc4f01c;
const PANTS = 0x2b2a33;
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

/** The bike's body: engine block, tank, seats, fork, swingarm, fender, exhaust, pegs, mirrors. */
function frameLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.3 * rig.style;
  const t = rig.tube * 1.3;
  // Engine block, filling the space under the tank: dark gray, no open frame triangle.
  lump.loft(blobRings(at(0, 0.5, -0.02), [0.2 * k, 0.21, 0.36], 3, ENGINE), 10);
  // The tank the knees grip: 0.45 wide, in the body color.
  lump.loft(blobRings(at(0, 1.0, -0.3), [0.225 * k, 0.13, 0.3], 3, BODY), 10);
  // The stepped seat: the rider's, then the pillion's step.
  lump.loft(blobRings(at(0, 0.775, 0.12), [0.17 * k, 0.045, 0.3], 3, BLACK), 10);
  lump.loft(blobRings(at(0, 0.8, 0.6), [0.16 * k, 0.05, 0.2], 3, BLACK), 8);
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
  // Mirrors on short stalks: small rounded rectangles, not diamonds.
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.22, 1.2, -0.62), at(x * 0.31, 1.29, -0.6), 0.016, BLACK, 5);
    lump.loft(blobRings(at(x * 0.33, 1.31, -0.59), [0.065 * k, 0.045 * k, 0.018], 3, BLACK), 8);
  }
  return lump;
}

/** The wide fairing in the body color. */
function fairingLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.3 * rig.style;
  lump.loft(blobRings(at(0, 1.0, -0.76), [0.3 * k, 0.2 * k, 0.2], 3, BODY), 10);
  lump.loft(blobRings(at(0, 0.88, -0.55), [0.26 * k, 0.17, 0.26], 3, BODY), 10);
  return lump;
}

/** The tall smoked windscreen, a thin ellipsoid tipped back, reaching 1.35 m. */
function screenLump(): Lump {
  const lump = new Lump();
  const tip = new Matrix4()
    .makeTranslation(0, 1.19, -0.64)
    .multiply(new Matrix4().makeRotationX(0.35));
  lump.loft(blobRings(at(0, 0, 0), [0.22, 0.17, 0.012], 4, SCREEN), 12, tip);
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

/** The lit twin headlight and the red tail light. */
function lightsLump(): Lump {
  const lump = new Lump();
  for (const x of [-1, 1]) {
    lump.loft(blobRings(at(x * 0.1, 0.99, -0.94), [0.09, 0.07, 0.035], 3, HEADLIGHT), 8);
  }
  lump.loft(blobRings(at(0, 1.08, 1.2), [0.11, 0.028, 0.014], 2, TAIL), 8);
  return lump;
}

/** Two hard panniers and a top box in the body color, with a plain dark panel on the box. */
function casesLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.15 * rig.style;
  for (const x of [-1, 1]) {
    box(lump, at(x * 0.36, 0.7, 0.8), [0.09 * k, 0.175, 0.225], BODY);
  }
  box(lump, at(0, 1.0, 0.98), [0.19 * k, 0.15, 0.2], BODY);
  // A plain dark panel on the box's back (where REF would be lettered).
  const zb = 0.98 + 0.2 + 0.002;
  lump.patch(
    [
      [at(-0.12, 0.93, zb), at(0.12, 0.93, zb)],
      [at(-0.12, 1.03, zb), at(0.12, 1.03, zb)],
    ],
    () => 0x1b1b20,
    [0, 0, 1],
  );
  return lump;
}

/** The rider's static body: hi-vis jacket, arms to the grips, pants, boots, gloves. */
function driverLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  // Toy: a hotter jacket so the rider reads from the chase camera.
  const jacket = mix(HIVIS, 0xd8ff00, rig.style);
  const [hx, hy, hz] = MOTO.hip;
  const [sx, sy, sz] = MOTO.shoulder;
  // Upright torso, rounded natural shoulders. Radii are [front-back, side to side].
  lump.loft(
    tubeRings(
      at(hx, hy, hz),
      at(sx, sy, sz),
      [
        { t: 0, r: [0.11, 0.165 * C], color: jacket },
        { t: 0.4, r: [0.115, 0.17 * C], color: jacket },
        { t: 0.8, r: [0.13, 0.2 * C], color: jacket },
        { t: 1, r: [0.1, 0.19 * C], color: jacket },
      ],
      { start: true, end: 'dome' },
    ),
    10,
  );
  // A plain dark rectangle patch on the jacket's back.
  const backAt = (y: number, x: number): V3 => {
    const t = (y - hy) / (sy - hy);
    const zc = hz + (sz - hz) * t;
    const rz = 0.115 + 0.015 * t;
    const rx = (0.17 + 0.03 * t) * C;
    return at(x, y, zc + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) + 0.003);
  };
  const cols = [-0.11, 0, 0.11];
  lump.patch(
    [1.0, 1.2].map((y) => cols.map((x) => backAt(y, x))),
    () => 0x1a1a1f,
    [0, 0, 1],
  );
  for (const x of [-1, 1]) {
    const shoulder: V3 = at(x * 0.2 * C, sy - 0.02, sz);
    const grip: V3 = at(x * MOTO.grip[0], MOTO.grip[1], MOTO.grip[2]);
    // Elbows slightly out and down: arms forward and relaxed.
    const elbow: V3 = at(
      (shoulder[0] + grip[0]) / 2 + x * 0.06,
      (shoulder[1] + grip[1]) / 2 - 0.07,
      (shoulder[2] + grip[2]) / 2,
    );
    ball(lump, shoulder, 0.058 * L, jacket, 8, 3);
    rod(lump, shoulder, elbow, 0.05 * L, jacket, 8);
    ball(lump, elbow, 0.05 * L, jacket, 6);
    rod(lump, elbow, grip, 0.042 * L, 0x2a2a33, 8);
    ball(lump, grip, 0.052 * rig.hand, 0x121216, 8, 3);
    // Knees forward, gripping the tank; the boot on the peg, under the hip.
    const hip: V3 = at(x * 0.13, hy, hz);
    const knee: V3 = at(x * 0.2, 0.84, -0.2);
    const ankle: V3 = at(x * MOTO.peg[0], 0.5, MOTO.peg[2] - 0.04);
    rod(lump, hip, knee, 0.085 * L, PANTS, 8);
    ball(lump, knee, 0.075 * L, PANTS, 8);
    rod(lump, knee, ankle, 0.062 * L, PANTS, 8);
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
  mesh(fairingLump(rig), lean, 'fairing', rig.style);
  mesh(screenLump(), lean, 'screen', rig.style);
  mesh(barsLump(), lean, 'bars', rig.style);
  mesh(lightsLump(), lean, 'lights', rig.style);
  mesh(casesLump(rig), lean, 'cases', rig.style);
  mesh(driverLump(rig), lean, 'driver', rig.style);

  // The rider's helmet turns about the neck to glare.
  const ref = new Group();
  ref.position.set(0, 1.24, 0.08);
  mesh(helmetLump(rig), ref, 'ref', rig.style);
  lean.add(ref);

  const beacon = new MeshBasicMaterial({ color: PALETTE.beacon });
  const light = new Lump();
  light.loft(blobRings(at(0, 0, 0), [0.07, 0.07, 0.07], 3, 0xffffff), 8);
  const lamp = new Mesh(light.build(), beacon);
  lamp.position.set(0, 1.25, 0.98);
  lean.add(lamp);

  root.add(blobShadow(0.8, 1.9));
  return { root, lean, ref, beacon };
}
