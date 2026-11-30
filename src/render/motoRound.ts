import {
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  type Object3D,
  SRGBColorSpace,
} from 'three';
import { ACTOR_SCALE, blobShadow, type MotoActor } from './actors';
import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { PALETTE } from './palette';
import { at, ball, mesh, rod, rigFor, ROUND_SCALE, shade, type RoundRig } from './riderRound';

/**
 * The referee's moto in the same ring-and-ball pipeline as the round riders: smooth shading,
 * vertex colors, a few merged meshes. A sport-tourer built to reference anchors (x forward from
 * the rear axle, y up, meters; the model's -z is forward, so a landmark at x sits at z = 0.75 - x):
 * a white-over-dark faired body with a red flank stripe, a dark glass screen, a tank hump, a stepped
 * seat, a boxer engine with its cylinder heads out either side, a right-hand silencer, white
 * panniers and top box, a red tail bar on a dark tail. At style 0 the dimensions are real; the dial
 * fattens it from there. `ref` is the pilot's helmet, which turns to glare; `beacon` flashes on the
 * top box.
 */

/** A landmark's model z from its x along the bike (the rear axle at x = 0, the wheelbase centered). */
const zOf = (x: number): number => 0.75 - x;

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

/** Colors by function: white bodywork on top, a dark lower half, luggage, tail, helmet and collar. */
const COLORS = {
  white: 0xe9ebef,
  dark: 0x25272d,
  stripe: 0xc4262b,
  luggage: 0xece5d8,
  tail: 0x23252b,
  helmet: 0xf2f2f4,
  collar: 0x1c1d22,
  visor: 0x0c0c10,
};

const SHOULDER_JOINT = at(0.26, 1.39, 0.262);
const GRIP = at(0.37, 1.08, -0.23);
const HIP_JOINT = at(0.14, 0.88, 0.37);
const PEG = at(0.24, 0.34, 0.15);
const ANKLE_JOINT = at(0.24, 0.43, 0.22);

/** The real dimensions the tests hold the model to (meters; x is the right-hand side). */
export const MOTO = {
  wheelbase: 1.5,
  length: 2.25,
  /** The reference anchors as [x from the rear axle, y]; a model z is 0.75 - x. */
  anchors: {
    rearAxle: [0, 0.315],
    frontAxle: [1.5, 0.3],
    headTop: [1.14, 0.98],
    headBottom: [1.27, 0.72],
    grips: [0.98, 1.05],
    screenBase: [1.4, 1.04],
    screenTop: [1.14, 1.43],
    noseTip: [1.63, 0.88],
    headlights: [1.57, 0.8],
    tankTop: [0.82, 0.94],
    seatFront: [0.66, 0.84],
    seatLow: [0.42, 0.81],
    seatStep: [0.22, 0.86],
    pillionTop: [0.05, 0.86],
    tailLight: [-0.42, 0.8],
    tailEnd: [-0.45, 0.74],
    swingarmPivot: [0.55, 0.36],
    pegs: [0.6, 0.34],
    pillionPegs: [0.16, 0.4],
    belly: [0.85, 0.14],
  } as const,
  /** Hip and shoulder joints on the center line: the back leans 12 degrees forward of vertical. */
  hip: [0, 0.88, 0.37] as const,
  shoulder: [0, 1.39, 0.262] as const,
  /** The right grip and the right foot peg (mirrored for the left). */
  grip: GRIP,
  peg: PEG,
  /** Limb radii: a jacket sleeve 1.3 times the cyclist's, a big thigh. */
  limbs: { upperArm: 0.065, forearm: 0.055, thigh: 0.095, shin: 0.07 },
  /** The right arm: the elbow out a little and dropped, the forearm near level to the grip. */
  arm: {
    shoulder: SHOULDER_JOINT,
    elbow: joint(SHOULDER_JOINT, GRIP, 0.34, 0.31, at(0.4, -1, 0)),
    hand: GRIP,
  },
  /** The right leg: thigh forward and down, the shin near vertical to the boot on the peg. */
  leg: {
    hip: HIP_JOINT,
    knee: joint(HIP_JOINT, ANKLE_JOINT, 0.36, 0.28, at(0.2, 0, -1)),
    ankle: ANKLE_JOINT,
  },
  /** The helmet turns at most this far (about 80 degrees) to glare. */
  glareTurn: 1.4,
  colors: COLORS,
};

const SILVER = 0xb9bdc5;
const HIVIS = 0xeeea14; // a yellower hi-vis than the lime kit
const SILVER_BAND = 0xd2d6dc;
const PANTS = 0x2a2b33;
const BOOT = 0x16161b;
const SEAT = 0x16161b;
const TIRE = 0x131318;
const HUB = 0xb4b8c0;
const RIM_FACE = 0x3c3f47;
const SCREEN = 0x232930;
const HEAD_DARK = 0x15181d;
const TAIL_RED = 0xe0201a;
const PLATE = 0xf2f0ea;
const PANEL = 0x3fae49;

const FRONT = { r: 0.3, w: 0.12 * 1.6, z: zOf(MOTO.anchors.frontAxle[0]) };
const REAR = { r: 0.315, w: 0.18 * 1.6, z: zOf(MOTO.anchors.rearAxle[0]) };

/** One color toward another by `t`. */
function mix(a: number, b: number, t: number): number {
  const ca = new Color().setHex(a, SRGBColorSpace);
  return ca.lerp(new Color().setHex(b, SRGBColorSpace), t).getHex(SRGBColorSpace);
}

/** A color shaded lighter above and darker below: `a` is the ring angle, 90 degrees up. */
const graded =
  (hex: number, top = 1.06, bottom = 0.8) =>
  (a: number): number =>
    shade(hex, bottom + (top - bottom) * ((Math.sin(a) + 1) / 2));

/** A mesh that shows both faces: for discs and slabs seen from either side. */
function doubleMesh(lump: Lump, parent: Object3D, name: string, style: number): Mesh {
  const m = mesh(lump, parent, name, style);
  (m.material as MeshLambertMaterial).side = DoubleSide;
  return m;
}

/** A fat dark tire on a lighter hub disc, turned about its axle (16 sides, no spokes). */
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
  tire.loft(
    [
      section(-0.45 * w, R - 0.1, TIRE),
      section(-0.5 * w, R - 0.05, TIRE),
      section(-0.38 * w, R - 0.006, TIRE),
      section(0.38 * w, R - 0.006, TIRE),
      section(0.5 * w, R - 0.05, TIRE),
      section(0.45 * w, R - 0.1, TIRE),
    ],
    16,
  );
  mesh(tire, group, 'tire', rig.style);
  // The cast wheel inside the tire: a lighter solid hub disc and a mid-gray rim face.
  const hub = new Lump();
  hub.loft(
    [
      section(0, 0, HUB),
      section(0, 0.07, HUB),
      section(0, 0.075, RIM_FACE),
      section(0, R - 0.1, RIM_FACE),
    ],
    16,
  );
  doubleMesh(hub, group, 'hub', rig.style);
  return group;
}

/**
 * A box with softened edges, along z: rings across it with the ends closed by flat poles. Octagonal
 * sections, so its width and height are exact; the rear end can taper.
 */
function box(
  lump: Lump,
  c: V3,
  half: V3,
  color: number | ((a: number) => number),
  bevel = 0.025,
  taper = 1,
): void {
  const [x, y, z] = c;
  // A squarish section: a superellipse, so a pannier seen from behind is a rounded square, not a ball.
  const squircle = (a: number): readonly [number, number] => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** 0.35, Math.sign(s) * Math.abs(s) ** 0.35];
  };
  const flat = typeof color === 'function' ? color(Math.PI / 2) : color;
  const ring = (dz: number, f: number, t = 1): Ring => ({
    c: at(x, y, z + dz),
    u: at(half[0] * f * t, 0, 0),
    v: at(0, half[1] * f * t, 0),
    // A pole is one point: it takes one color, so the end faces are not a fan of gradients.
    color: f === 0 ? flat : color,
    shape: squircle,
  });
  lump.loft(
    [
      ring(-half[2], 0),
      ring(-half[2], 0.88),
      ring(-half[2] + bevel, 1),
      ring(half[2] - bevel, 1, taper),
      ring(half[2], 0.88, taper),
      ring(half[2], 0),
    ],
    12,
  );
}

/** A shell lofted along the bike from stations [x, top, bottom, half-width], poles at the two ends. */
function shell(
  lump: Lump,
  stations: readonly (readonly [number, number, number, number])[],
  color: (a: number) => number,
  sides = 12,
): void {
  const ring = (x: number, top: number, bottom: number, hw: number, pole = false): Ring => ({
    c: at(0, (top + bottom) / 2, zOf(x)),
    u: at(pole ? 0 : hw, 0, 0),
    v: at(0, pole ? 0 : (top - bottom) / 2, 0),
    color,
  });
  const first = stations[0]!;
  const last = stations[stations.length - 1]!;
  lump.loft(
    [
      ring(first[0], first[1], first[2], first[3], true),
      ...stations.map(([x, t, b, w]) => ring(x, t, b, w)),
      ring(last[0], last[1], last[2], last[3], true),
    ],
    sides,
  );
}

/**
 * The fairing: one shell, white above and dark below with a red stripe along each flank, a wedge
 * from a narrow nose widening to 0.64 at the dash, deep over the engine, with a front fender.
 */
function fairingLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.12 * rig.style;
  const paint = (a: number): number => {
    const s = Math.sin(a);
    const c = Math.abs(Math.cos(a));
    // The flank stripe: red along the widest part of each side, a hand's width tall.
    if (c > 0.8 && Math.abs(s - 0.02) < 0.2) return COLORS.stripe;
    if (s < 0.02) return shade(COLORS.dark, 0.9 + 0.3 * (s + 1));
    return shade(COLORS.white, 0.84 + 0.2 * s);
  };
  shell(
    lump,
    [
      [1.635, 0.92, 0.84, 0.05],
      [1.6, 0.98, 0.7, 0.11],
      [1.55, 1.07, 0.52, 0.17],
      [1.48, 1.11, 0.45, 0.22],
      [1.4, 1.13, 0.43, 0.26],
      [1.3, 1.13, 0.42, 0.3],
      [1.2, 1.12, 0.46, 0.32],
      [1.1, 1.07, 0.55, 0.31],
      [1.03, 1.01, 0.7, 0.27],
      [1.0, 0.9, 0.8, 0.2],
    ].map(([x, t, b, w]) => [x!, t!, b!, w! * k] as const),
    paint,
    14,
  );
  return lump;
}

/** The tank: a flat-topped hump from x 0.62 to 1.10, white above and dark below, 0.36 at its widest. */
function tankLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.12 * rig.style;
  const paint = (a: number): number => {
    const s = Math.sin(a);
    return s < -0.15
      ? shade(COLORS.dark, 1.0 + 0.2 * (s + 1))
      : shade(COLORS.white, 0.86 + 0.18 * s);
  };
  shell(
    lump,
    [
      [1.12, 0.97, 0.64, 0.12],
      [1.05, 0.96, 0.62, 0.17],
      [0.95, 0.945, 0.6, 0.18],
      [0.82, 0.94, 0.6, 0.18],
      [0.72, 0.91, 0.62, 0.15],
      [0.64, 0.86, 0.66, 0.12],
      [0.6, 0.84, 0.76, 0.08],
    ].map(([x, t, b, w]) => [x!, t!, b!, w! * k] as const),
    paint,
    12,
  );
  return lump;
}

/** The front fender: a thin white shell 0.14 wide, lip at x 1.72, crown 0.67, over the front tire. */
function fenderLump(): Lump {
  const lump = new Lump();
  shell(
    lump,
    [
      [1.72, 0.44, 0.4, 0.05],
      [1.66, 0.55, 0.51, 0.07],
      [1.55, 0.67, 0.63, 0.07],
      [1.42, 0.62, 0.58, 0.07],
      [1.28, 0.52, 0.48, 0.07],
    ],
    (a) => shade(COLORS.white, 0.85 + 0.2 * Math.sin(a)),
    8,
  );
  return lump;
}

/**
 * The windscreen: a thick dark slab (5 cm) rising from the fairing top, 55 to 65 degrees from
 * horizontal, 0.45 wide at the base and 0.36 at the top, so it has an edge against the white.
 */
function screenLump(): Lump {
  const lump = new Lump();
  const [bx, by] = MOTO.anchors.screenBase;
  const [tx, ty] = MOTO.anchors.screenTop;
  lump.loft(
    tubeRings(at(0, by, zOf(bx)), at(0, ty, zOf(tx)), [
      { t: 0, r: [0.03, 0.012], color: SCREEN },
      { t: 0.03, r: [0.225, 0.025], color: SCREEN },
      { t: 0.5, r: [0.205, 0.025], color: mix(SCREEN, 0x39414b, 0.5) },
      { t: 0.97, r: [0.18, 0.025], color: 0x39414b },
      { t: 1, r: [0.03, 0.012], color: 0x39414b },
    ]),
    10,
  );
  return lump;
}

/** The seat: a dished rider seat, a 5 cm step up to the pillion pad. */
function seatLump(): Lump {
  const lump = new Lump();
  const stations: [number, number, number][] = [
    [0.7, 0.83, 0.1],
    [0.66, 0.84, 0.13],
    [0.55, 0.83, 0.16],
    [0.42, 0.81, 0.19],
    [0.32, 0.815, 0.19],
    [0.245, 0.835, 0.17],
    [0.225, 0.86, 0.17],
    [0.12, 0.865, 0.17],
    [0.0, 0.86, 0.17],
    [-0.08, 0.85, 0.15],
  ];
  const ring = (x: number, top: number, hw: number, pole = false): Ring => ({
    c: at(0, top - 0.035, zOf(x)),
    u: at(pole ? 0 : hw, 0, 0),
    v: at(0, pole ? 0 : 0.035, 0),
    color: graded(SEAT, 1.5, 0.6),
  });
  const first = stations[0]!;
  const last = stations[stations.length - 1]!;
  lump.loft(
    [
      ring(first[0], first[1], first[2], true),
      ...stations.map(([x, t, w]) => ring(x, t, w)),
      ring(last[0], last[1], last[2], true),
    ],
    8,
  );
  return lump;
}

/**
 * The engine: a dark block with a gearbox behind it, a sump low under the belly (a gap under it)
 * and the two boxer cylinder heads sticking out left and right.
 */
function engineLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.1 * rig.style;
  const ENGINE = 0x23252b;
  const CASE = 0x3a3d45;
  box(lump, at(0, 0.42, zOf(0.91)), [0.19 * k, 0.2, 0.31], graded(ENGINE, 1.3, 0.8), 0.04); // x 0.60 to 1.22
  box(lump, at(0, 0.43, zOf(0.46)), [0.14 * k, 0.15, 0.16], graded(CASE, 1.2, 0.8), 0.03); // gearbox x 0.30 to 0.62
  lump.loft(blobRings(at(0, 0.2, zOf(0.85)), [0.1, 0.05, 0.12], 2, ENGINE), 8); // the sump
  for (const x of [-1, 1]) {
    lump.loft(
      tubeRings(
        at(x * 0.1, 0.4, zOf(0.93)),
        at(x * 0.26, 0.4, zOf(0.93)),
        [
          { t: 0, r: 0.085, color: CASE },
          { t: 0.7, r: 0.085, color: 0x4b4f58 },
          { t: 1, r: 0.075, color: 0x8f939c },
        ],
        { end: 'dome' },
      ),
      8,
    );
  }
  return lump;
}

/** The right-hand silencer, about 0.45 long, tilted up at the tail under the pannier, and its header. */
function exhaustLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.08 * rig.style;
  lump.loft(
    tubeRings(
      at(0.22, 0.3, zOf(0.26)),
      at(0.22, 0.335, zOf(-0.14)),
      [
        { t: 0, r: 0.085 * k, color: 0xa4a8b0 },
        { t: 0.85, r: 0.085 * k, color: SILVER },
        { t: 1, r: 0.075 * k, color: 0xdadde3 },
      ],
      { end: true },
    ),
    10,
  );
  // The header pipe from the right cylinder head down to the silencer.
  rod(lump, at(0.26, 0.38, zOf(0.93)), at(0.22, 0.3, zOf(0.26)), 0.028, 0x8a8e96, 6);
  return lump;
}

/** The swingarm: a thick shaft housing on the right ending in a round hub housing 0.20 across, a thin arm on the left. */
function swingarmLump(): Lump {
  const lump = new Lump();
  const [px, py] = MOTO.anchors.swingarmPivot;
  const [ax, ay] = MOTO.anchors.rearAxle;
  const ARM = 0x30333a;
  rod(lump, at(0.11, py, zOf(px)), at(0.11, ay, zOf(ax)), 0.05, ARM, 8);
  rod(lump, at(-0.11, py, zOf(px)), at(-0.11, ay, zOf(ax)), 0.03, ARM, 6);
  const face = (x: number, r: number): Ring => ({
    c: at(x, ay, zOf(ax)),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color: 0x3c3f47,
  });
  lump.loft([face(0.1, 0), face(0.1, 0.1), face(0.17, 0.1), face(0.17, 0)], 10);
  return lump;
}

/** The fork: two thick tubes 0.20 apart along the steering axis, a triple clamp at each end. */
function forkLump(): Lump {
  const lump = new Lump();
  const FORK = 0x30333a;
  const [tx, ty] = [1.17, 0.92];
  const [fx, fy] = MOTO.anchors.frontAxle;
  for (const x of [-1, 1]) {
    lump.loft(
      tubeRings(at(x * 0.1, ty, zOf(tx)), at(x * 0.1, fy, zOf(fx)), [
        { t: 0, r: 0.045, color: FORK },
        { t: 1, r: 0.045, color: 0x565a63 },
      ]),
      8,
    );
  }
  const [hx, hy] = MOTO.anchors.headBottom;
  for (const [cx, cy] of [
    [1.17, 0.93],
    [hx, hy],
  ] as const) {
    lump.loft(
      tubeRings(
        at(-0.13, cy, zOf(cx)),
        at(0.13, cy, zOf(cx)),
        [
          { t: 0, r: 0.04, color: FORK },
          { t: 1, r: 0.04, color: FORK },
        ],
        { start: 'dome', end: 'dome' },
      ),
      8,
    );
  }
  return lump;
}

/** The handlebar: 0.74 across, rising from the top clamp to a grip each side. */
function barsLump(): Lump {
  const lump = new Lump();
  const [gx, gy, gz] = MOTO.grip;
  const [hx, hy] = MOTO.anchors.headTop;
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.06, hy + 0.03, zOf(hx)), at(x * (gx - 0.03), gy, gz), 0.02, 0x2a2c33, 6);
    ball(lump, at(x * gx, gy, gz), 0.032, 0x111115, 8);
  }
  return lump;
}

/** Mirrors: big black rounded heads about 0.24 x 0.16 on thick stalks from the fairing shoulders, 0.90 across. */
function mirrorsLump(): Lump {
  const lump = new Lump();
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.26, 1.1, zOf(1.19)), at(x * 0.33, 1.19, zOf(1.17)), 0.02, 0x15161a, 6);
    lump.loft(blobRings(at(x * 0.33, 1.2, zOf(1.17)), [0.12, 0.08, 0.02], 4, 0x15161a), 8);
  }
  return lump;
}

/** The lights: two dark twin-eye headlights on the nose, a red tail bar, a white plate low on the tail. */
function lightsLump(): Lump {
  const lump = new Lump();
  const [lx, ly] = MOTO.anchors.headlights;
  for (const x of [-1, 1]) {
    lump.loft(blobRings(at(x * 0.11, ly, zOf(lx + 0.005)), [0.062, 0.05, 0.025], 4, HEAD_DARK), 8);
  }
  // The tail bar: 0.35 wide, red, on the dark tail.
  const [tx, ty] = MOTO.anchors.tailLight;
  lump.loft(blobRings(at(0, ty, zOf(tx - 0.015)), [0.175, 0.03, 0.018], 2, TAIL_RED), 10);
  // The plate: a white block 0.52 x 0.11 hanging low on the tail.
  const z = zOf(-0.452);
  lump.patch(
    [
      [at(-0.26, 0.545, z), at(0.26, 0.545, z)],
      [at(-0.26, 0.655, z), at(0.26, 0.655, z)],
    ],
    () => PLATE,
    [0, 0, 1],
  );
  return lump;
}

/** The dark tail bodywork under the pillion seat, where the red tail bar sits. */
function tailLump(): Lump {
  const lump = new Lump();
  shell(
    lump,
    [
      [0.12, 0.8, 0.6, 0.17],
      [-0.1, 0.82, 0.62, 0.17],
      [-0.3, 0.82, 0.64, 0.16],
      [-0.43, 0.8, 0.66, 0.14],
      [-0.455, 0.76, 0.7, 0.1],
    ],
    graded(COLORS.tail, 1.3, 0.8),
    10,
  );
  return lump;
}

/**
 * Two hard panniers (0.30 square from the rear, 0.95 across, slightly tapered to the rear) and a
 * top box on its rack over the tail, 0.5 wide, all warm off-white above with dark bases.
 */
function luggageLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.06 * rig.style;
  const paint = (a: number): number => {
    const s = Math.sin(a);
    return s < -0.3 ? shade(COLORS.dark, 1.1) : shade(COLORS.luggage, 0.9 + 0.14 * s);
  };
  for (const x of [-1, 1]) {
    box(lump, at(x * 0.325 * k, 0.57, zOf(-0.19)), [0.15 * k, 0.165, 0.355], paint, 0.03, 0.88);
  }
  box(lump, at(0, 1.06, zOf(-0.325)), [0.24 * k, 0.18, 0.25], paint, 0.04, 0.94);
  return lump;
}

/** Plain number panels (no text, no logo): one each side of the top box and one at the top of the screen. */
function panelsLump(): Lump {
  const lump = new Lump();
  for (const x of [-1, 1]) {
    const w = x * 0.246;
    const z0 = zOf(-0.325) - 0.12;
    const z1 = zOf(-0.325) + 0.12;
    lump.patch(
      [
        [at(w, 0.99, z0), at(w, 0.99, z1)],
        [at(w, 1.13, z0), at(w, 1.13, z1)],
      ],
      () => PANEL,
      [x, 0, 0],
    );
  }
  // On the screen's face, near its top: 0.22 x 0.14.
  const [bx, by] = MOTO.anchors.screenBase;
  const [tx, ty] = MOTO.anchors.screenTop;
  const dx = (tx - bx) / Math.hypot(tx - bx, ty - by);
  const dy = (ty - by) / Math.hypot(tx - bx, ty - by);
  const cx = bx + (tx - bx) * 0.8 + dy * 0.03;
  const cy = by + (ty - by) * 0.8 - dx * 0.03;
  const corner = (side: number, along: number): V3 =>
    at(side * 0.11, cy + dy * along, zOf(cx + dx * along));
  lump.patch(
    [
      [corner(-1, -0.07), corner(1, -0.07)],
      [corner(-1, 0.07), corner(1, 0.07)],
    ],
    () => PANEL,
    [0, dy, -dx],
  );
  return lump;
}

/** A thin whip antenna, 2 cm thick, rising and leaning back from the top box's rear. */
function antennaLump(): Lump {
  const lump = new Lump();
  rod(lump, at(0, 1.22, zOf(-0.5)), at(0, 1.78, zOf(-0.6)), 0.01, 0x1a1b20, 5);
  return lump;
}

/** The foot pegs: short bars the boots rest on. */
function pegsLump(): Lump {
  const lump = new Lump();
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.17, PEG[1], PEG[2]), at(x * 0.32, PEG[1], PEG[2]), 0.014, 0x8a8e96, 6);
    const [px, py] = MOTO.anchors.pillionPegs;
    rod(lump, at(x * 0.2, py, zOf(px)), at(x * 0.34, py, zOf(px)), 0.014, 0x8a8e96, 6);
  }
  return lump;
}

/** The pilot's static body: hi-vis jacket with silver bands, real arms to gloved fists, thick thighs, boots. */
function driverLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  const R = MOTO.limbs;
  // Toy: a hotter jacket so the rider reads from the chase camera.
  const jacket = mix(HIVIS, 0xfff200, rig.style);
  const [hx, hy, hz] = MOTO.hip;
  const [, sy, sz] = MOTO.shoulder;
  // The seat: pants round the hips and seat, under the jacket's hem.
  lump.loft(blobRings(at(0, hy - 0.04, hz + 0.01), [0.19 * C, 0.1, 0.15], 3, PANTS), 10);
  // Upright torso with a waist, rounded natural shoulders and two reflective bands. Radii are
  // [front-back, side to side].
  lump.loft(
    tubeRings(
      at(hx, hy, hz),
      at(0, sy, sz),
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
    [1.22, 1.3].map((y) => cols.map((x) => backAt(y, x))),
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
    // Thick thighs forward and down, the shin near vertical to the boots on the pegs.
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

/** The pilot's helmet: a white full-face shell with a dark visor band across the front, stylized 1.3 times. */
function helmetLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const s = rig.head * 1.3;
  const near = (a: number, deg: number, within: number): boolean =>
    Math.abs((((a * 180) / Math.PI - deg + 540) % 360) - 180) < within;
  // y from the chin up (centered 0.13 above the pivot), half-width, half-depth, center z.
  const shellRings: [number, number, number, number, boolean][] = [
    [-0.13, 0.05, 0.07, -0.06, false],
    [-0.09, 0.105, 0.125, -0.03, false],
    [-0.04, 0.133, 0.148, 0, true],
    [0.02, 0.135, 0.15, 0.005, true],
    [0.08, 0.122, 0.138, 0.01, false],
    [0.115, 0.075, 0.09, 0.012, false],
    [0.13, 0, 0, 0.012, false],
  ];
  const rings: Ring[] = shellRings.map(([y, rx, rz, cz, band]) => ({
    c: at(0, (y + 0.13) * s, cz * s),
    u: at(rx * s, 0, 0),
    v: at(0, 0, rz * s),
    // The visor: a dark band across the front (-z is 270 degrees).
    color: (a: number) =>
      band && near(a, 270, 62) ? COLORS.visor : shade(COLORS.helmet, 0.9 + 0.1 * Math.sin(a)),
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
  mesh(fairingLump(rig), lean, 'fairing', rig.style);
  mesh(tankLump(rig), lean, 'tank', rig.style);
  mesh(fenderLump(), lean, 'fender', rig.style);
  doubleMesh(screenLump(), lean, 'screen', rig.style);
  mesh(seatLump(), lean, 'seat', rig.style);
  mesh(engineLump(rig), lean, 'engine', rig.style);
  mesh(exhaustLump(rig), lean, 'exhaust', rig.style);
  mesh(swingarmLump(), lean, 'swingarm', rig.style);
  mesh(forkLump(), lean, 'fork', rig.style);
  mesh(barsLump(), lean, 'bars', rig.style);
  mesh(mirrorsLump(), lean, 'mirrors', rig.style);
  mesh(lightsLump(), lean, 'lights', rig.style);
  mesh(tailLump(), lean, 'tail', rig.style);
  mesh(luggageLump(rig), lean, 'luggage', rig.style);
  doubleMesh(panelsLump(), lean, 'panels', rig.style);
  mesh(antennaLump(), lean, 'antenna', rig.style);
  mesh(pegsLump(), lean, 'pegs', rig.style);
  mesh(driverLump(rig), lean, 'driver', rig.style);

  // The pilot's helmet turns about the neck to glare.
  const ref = new Group();
  ref.position.set(0, 1.45, 0.25);
  mesh(helmetLump(rig), ref, 'ref', rig.style);
  lean.add(ref);

  const beacon = new MeshBasicMaterial({ color: PALETTE.beacon });
  const light = new Lump();
  light.loft(blobRings(at(0, 0, 0), [0.07, 0.07, 0.07], 3, 0xffffff), 8);
  const lamp = new Mesh(light.build(), beacon);
  lamp.position.set(0, 1.3, zOf(-0.325));
  lean.add(lamp);

  root.add(blobShadow(0.8, 1.9));
  return { root, lean, ref, beacon };
}
