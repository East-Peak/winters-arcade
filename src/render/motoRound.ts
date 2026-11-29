import { Color, Group, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { ACTOR_SCALE, blobShadow, type MotoActor } from './actors';
import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { PALETTE } from './palette';
import { at, ball, mesh, rod, rigFor, ROUND_SCALE, shade, type RoundRig } from './riderRound';

/**
 * The referee's moto in the same ring-and-ball pipeline as the round riders: smooth shading,
 * vertex colors, a few merged meshes. A motorbike (round wheels, tank, seats, fork, bars,
 * exhaust), a rider in dark kit and a pillion ref upright behind in the striped top, who turns to
 * glare; the beacon on the tail. It follows the same `style` as the riders. Model space: forward
 * is -z, up is +y, origin on the road. Behaviors are the old moto's: `ref` turns, `beacon` flashes.
 */

const BODY = PALETTE.motoBody;
const TRIM = PALETTE.motoTrim;
const WHITE = PALETTE.tentWhite;
const WHEEL_R = 0.38;
const WHEEL_Z = 0.75;
const BOOT = 0x25242b;

/** One color toward another by `t`. */
function mix(a: number, b: number, t: number): number {
  const ca = new Color().setHex(a, SRGBColorSpace);
  return ca.lerp(new Color().setHex(b, SRGBColorSpace), t).getHex(SRGBColorSpace);
}

function wheel(z: number, rig: RoundRig): Group {
  const fat = rig.tire;
  const group = new Group();
  group.position.set(0, WHEEL_R, z);
  const tire = new Lump();
  const section = (x: number, r: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color: PALETTE.tire,
  });
  tire.loft(
    [
      section(-0.07 * fat, WHEEL_R - 0.1 * (1 + 0.4 * rig.style)),
      section(-0.085 * fat, WHEEL_R - 0.02),
      section(0.085 * fat, WHEEL_R - 0.02),
      section(0.07 * fat, WHEEL_R - 0.1 * (1 + 0.4 * rig.style)),
    ],
    18,
  );
  // The hub: a solid disc, so the wheel reads as a wheel from the side.
  tire.loft(
    [section(-0.045, 0), section(-0.035, 0.14), section(0.035, 0.14), section(0.045, 0)].map(
      (r) => ({ ...r, color: PALETTE.post }),
    ),
    10,
  );
  mesh(tire, group, 'tire', rig.style);
  return group;
}

/** A leg bent at the knee: thigh and shin as one loft through the knee, boot on the peg. */
function leg(lump: Lump, hip: V3, knee: V3, foot: V3, r: number, color: number): void {
  lump.loft(
    tubeRings(hip, knee, [
      { t: 0, r: r * 1.1, color },
      { t: 1, r, color },
    ]),
    6,
  );
  lump.loft(
    tubeRings(knee, foot, [
      { t: 0, r, color },
      { t: 1, r: r * 0.8, color },
    ]),
    6,
  );
  ball(lump, knee, r * 1.05, color, 6);
}

function helmetHead(
  lump: Lump,
  center: V3,
  scale: number,
  helmet: number,
  visor: boolean,
  skin: number,
): void {
  const [x, y, z] = center;
  lump.loft(blobRings(at(x, y, z), [0.095 * scale, 0.105 * scale, 0.1 * scale], 3, skin), 8);
  const dome = blobRings(
    at(x, y + 0.012 * scale, z + 0.004 * scale),
    [0.112 * scale, 0.115 * scale, 0.122 * scale],
    3,
    helmet,
    0,
    Math.PI * 0.62,
  );
  lump.loft(dome, 8);
  if (visor)
    lump.loft(
      blobRings(
        at(x, y + 0.01 * scale, z - 0.07 * scale),
        [0.09 * scale, 0.025 * scale, 0.04 * scale],
        2,
        0x16151b,
      ),
      8,
    );
}

function frameLump(rig: RoundRig): Lump {
  const lump = new Lump();
  // The arcade bike is chunkier: fuller body forms, thicker tubes.
  const k = 1 + 0.4 * rig.style;
  const t = rig.tube;
  // Engine, tank, the two seats, the tail and a headlight: round forms in the body color.
  lump.loft(blobRings(at(0, 0.52, 0.05), [0.19 * k, 0.2 * k, 0.3], 3, shade(BODY, 0.85)), 8);
  lump.loft(blobRings(at(0, 0.93, -0.3), [0.17 * k, 0.13 * k, 0.3], 3, BODY), 8);
  lump.loft(blobRings(at(0, 0.9, 0.2), [0.15 * k, 0.055 * k, 0.25], 2, TRIM), 8);
  lump.loft(blobRings(at(0, 0.92, 0.7), [0.16 * k, 0.055 * k, 0.24], 2, TRIM), 8);
  lump.loft(blobRings(at(0, 0.8, 0.84), [0.15 * k, 0.1 * k, 0.2], 2, BODY), 8);
  lump.loft(blobRings(at(0, 1.0, -0.66), [0.1 * k, 0.1 * k, 0.07], 2, WHITE), 8);
  // Steering head, fork to the front hub, rear arm to the back hub.
  rod(lump, at(0, 1.02, -0.55), at(0, 0.8, -0.58), 0.04 * t, TRIM, 6);
  for (const x of [-1, 1]) {
    rod(
      lump,
      at(x * 0.08, 0.95, -0.56),
      at(x * 0.08, WHEEL_R, -WHEEL_Z),
      0.025 * t,
      shade(BODY, 0.7),
      6,
    );
    rod(lump, at(x * 0.1, 0.4, 0.15), at(x * 0.1, WHEEL_R, WHEEL_Z), 0.03 * t, TRIM, 6);
  }
  // Handlebar across, with a grip at each end, and a mirror stalk.
  rod(lump, at(-0.3, 1.12, -0.5), at(0.3, 1.12, -0.5), 0.02 * t, TRIM, 6);
  // Exhaust: a pipe from the engine back to a muffler, on the right.
  lump.loft(
    tubeRings(
      at(0.18, 0.35, 0.0),
      at(0.2, 0.42, 0.9),
      [
        { t: 0, r: 0.025 * t, color: shade(BODY, 0.6) },
        { t: 0.5, r: 0.03 * t, color: shade(BODY, 0.6) },
        { t: 0.6, r: 0.05 * t, color: PALETTE.post },
        { t: 1, r: 0.05 * t, color: PALETTE.post },
      ],
      { end: true },
    ),
    8,
  );
  return lump;
}

/** The moto rider: dark kit, leaning to the bars, a full-face helmet. Returns nothing: merged into one lump. */
function driverLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  // Toy: a bold blue jacket instead of black, so the rider reads from the chase camera.
  const jacket = mix(TRIM, 0x2b5fd0, rig.style);
  const hip: V3 = at(0, 0.98, 0.2);
  const shoulder: V3 = at(0, 1.48, -0.02);
  lump.loft(
    tubeRings(
      hip,
      shoulder,
      [
        { t: 0, r: [0.14 * C, 0.1 * C], color: jacket },
        { t: 0.45, r: [0.13 * C, 0.1 * C], color: jacket },
        { t: 0.8, r: [0.17 * C, 0.11 * C], color: shade(jacket, 1.25) },
        { t: 1, r: [0.18 * C, 0.1 * C], color: shade(jacket, 1.25) },
      ],
      { start: true },
    ),
    8,
  );
  helmetHead(lump, at(0, 1.62, -0.07), rig.head, WHITE, true, rig.skin);
  for (const x of [-1, 1]) {
    const sh: V3 = at(x * 0.19 * C, 1.45, -0.03);
    const grip: V3 = at(x * 0.3, 1.12, -0.5);
    const elbow: V3 = at(x * 0.27, 1.2, -0.25);
    ball(lump, sh, 0.06 * L, jacket, 6);
    rod(lump, sh, elbow, 0.045 * L, jacket, 6);
    rod(lump, elbow, grip, 0.04 * L, jacket, 6);
    ball(lump, grip, 0.055 * rig.hand, 0x1d1b22, 6);
    leg(
      lump,
      at(x * 0.12, 0.98, 0.2),
      at(x * 0.19, 0.82, -0.1),
      at(x * 0.2, 0.48, 0.05),
      0.07 * L,
      TRIM,
    );
    lump.loft(
      blobRings(
        at(x * 0.2, 0.44, 0.0),
        [0.06 * rig.shoe, 0.05 * rig.shoe, 0.12 * rig.shoe],
        2,
        BOOT,
      ),
      6,
    );
  }
  return lump;
}

/** The ref's upper body, built in a frame at the pillion's waist so it can turn to glare. */
function refLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  // The striped top: black and white bands, crisp.
  // Toy: three wide bands, black, white, black, that read from the chase camera.
  const wide = rig.style > 0;
  const bands = wide
    ? [TRIM, TRIM, WHITE, WHITE, TRIM, TRIM]
    : [TRIM, TRIM, WHITE, WHITE, TRIM, TRIM, WHITE, WHITE];
  const ts = wide ? [0, 0.3, 0.34, 0.64, 0.68, 1] : [0, 0.22, 0.26, 0.48, 0.52, 0.74, 0.78, 1];
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, 0.5, -0.03),
      ts.map((t, i) => ({
        t,
        r: [(0.14 + 0.04 * t) * C, (0.1 + 0.01 * t) * C] as const,
        color: bands[i]!,
      })),
      { start: true },
    ),
    8,
  );
  helmetHead(lump, at(0, 0.64, -0.04), rig.head, WHITE, false, rig.skin);
  for (const x of [-1, 1]) {
    const sh: V3 = at(x * 0.19 * C, 0.46, -0.02);
    ball(lump, sh, 0.055 * L, TRIM, 6);
    rod(lump, sh, at(x * 0.2, 0.12, -0.05), 0.04 * L, rig.skin, 6);
    ball(lump, at(x * 0.2, 0.1, -0.06), 0.05 * rig.hand, rig.skin, 6);
  }
  return lump;
}

/** The pillion's legs and boots, fixed on the seat while the upper body turns. */
function pillionLegs(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  for (const x of [-1, 1]) {
    leg(
      lump,
      at(x * 0.12, 0.98, 0.62),
      at(x * 0.2, 0.84, 0.35),
      at(x * 0.22, 0.5, 0.5),
      0.065 * L,
      TRIM,
    );
    lump.loft(
      blobRings(
        at(x * 0.22, 0.46, 0.46),
        [0.055 * rig.shoe, 0.05 * rig.shoe, 0.11 * rig.shoe],
        2,
        BOOT,
      ),
      6,
    );
  }
  return lump;
}

export function createRoundMoto(style = 0): MotoActor {
  const rig = rigFor(style);
  const root = new Group();
  const lean = new Group();
  lean.scale.setScalar(ACTOR_SCALE * ROUND_SCALE * rig.grow);
  root.add(lean);

  lean.add(wheel(WHEEL_Z, rig), wheel(-WHEEL_Z, rig));
  mesh(frameLump(rig), lean, 'frame', rig.style);
  mesh(driverLump(rig), lean, 'driver', rig.style);
  mesh(pillionLegs(rig), lean, 'pillion legs', rig.style);

  // The ref's upper body turns about the pillion's waist.
  const ref = new Group();
  ref.position.set(0, 1.0, 0.6);
  mesh(refLump(rig), ref, 'ref', rig.style);
  lean.add(ref);

  const beacon = new MeshBasicMaterial({ color: PALETTE.beacon });
  const light = new Lump();
  light.loft(blobRings(at(0, 0, 0), [0.1, 0.1, 0.1], 3, 0xffffff), 8);
  const lamp = new Mesh(light.build(), beacon);
  lamp.position.set(0, 1.17, 0.95);
  lean.add(lamp);
  // A post for the lamp, so it does not float.
  const post = new Lump();
  rod(post, at(0, 0.88, 0.95), at(0, 1.12, 0.95), 0.025, TRIM, 6);
  mesh(post, lean, 'beacon post', rig.style);

  root.add(blobShadow(0.7, 1.5));
  return { root, lean, ref, beacon };
}
