import {
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  type Object3D,
  SRGBColorSpace,
  Vector3,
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

const SHOULDER_JOINT = at(0.2, 1.39, 0.262);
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
    knee: joint(HIP_JOINT, ANKLE_JOINT, 0.36, 0.28, at(0.04, 0, -1)),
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
const SCREEN_SMOKE = 0x6c7683; // smoke gray, about 45% value and slightly blue
const SCREEN_SMOKE_TOP = 0x7a8592;
const SCREEN_EDGE = 0x2c333b;
const HEAD_DARK = 0x15181d;
const TAIL_RED = 0xe0201a;
const PLATE = 0xf2f0ea;
const GLOVE = 0x121216;
const YOKE = 0x2a2d33; // the dark shoulder yoke
/** The two silver torso bands, as fractions of the torso's height (stylized 1.7 times wide). */
const BANDS = [
  [0.33, 0.41],
  [0.63, 0.71],
] as const;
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
  sides = 12,
  rear: number | null = null,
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
  // An optional dark edge band round the rear face: the rear bevel ring takes `rear`, the face stays light.
  const back = (dz: number, f: number, t = 1): Ring => ({
    ...ring(dz, f, t),
    color: rear ?? (f === 0 ? flat : color),
  });
  lump.loft(
    [
      ring(-half[2], 0),
      ring(-half[2], 0.88),
      ring(-half[2] + bevel, 1),
      ring(half[2] - bevel, 1, taper),
      back(half[2], 0.88, taper),
      ring(half[2], 0),
    ],
    sides,
  );
}

/**
 * A shell lofted along the bike from stations [x, top, bottom, half-width], poles at the two ends.
 * `half` builds only the upper or lower half (the flat base closes it), so a white upper and a dark
 * lower meet in a hard edge at the mid-height line, for the cost of one full shell.
 */
function shell(
  lump: Lump,
  stations: readonly (readonly [number, number, number, number])[],
  color: (a: number) => number,
  sides = 12,
  half: 'full' | 'up' | 'down' = 'full',
): void {
  // The ring angle each vertex stands for: a half shell spreads its vertices over 180 degrees.
  const angle = (a: number): number =>
    half === 'full' ? a : (half === 'up' ? 0 : Math.PI) + (a * sides) / (2 * (sides - 1));
  const ring = (x: number, top: number, bottom: number, hw: number, pole = false): Ring => ({
    c: at(0, (top + bottom) / 2, zOf(x)),
    u: at(pole ? 0 : hw, 0, 0),
    v: at(0, pole ? 0 : (top - bottom) / 2, 0),
    color: (a) => color(angle(a)),
    ...(half === 'full'
      ? {}
      : { shape: (a: number) => [Math.cos(angle(a)), Math.sin(angle(a))] as const }),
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

/** The fairing's stations: [x, top, bottom, half-width], a V nose widening to 0.64 at the dash. */
const FAIRING: readonly (readonly [number, number, number, number])[] = [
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
];

/** The fairing station at x: top, bottom, half-width. */
function fairingAt(x: number): { top: number; bottom: number; hw: number } {
  for (let i = 0; i + 1 < FAIRING.length; i++) {
    const a = FAIRING[i]!;
    const b = FAIRING[i + 1]!;
    if (x <= a[0] && x >= b[0]) {
      const t = (a[0] - x) / (a[0] - b[0]);
      return {
        top: a[1] + (b[1] - a[1]) * t,
        bottom: a[2] + (b[2] - a[2]) * t,
        hw: a[3] + (b[3] - a[3]) * t,
      };
    }
  }
  return { top: 1.0, bottom: 0.8, hw: 0.2 };
}

/**
 * The fairing: white above a hard edge at mid-height and charcoal below, a red flank stripe about
 * 6 cm tall straddling the edge along each side, a V nose widening to 0.64 at the dash, a small
 * beak under the nose.
 */
function fairingLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.12 * rig.style;
  const stations = FAIRING.map(([x, t, b, w]) => [x, t, b, w * k] as const);
  shell(lump, stations, (a) => shade(COLORS.white, 0.84 + 0.2 * Math.sin(a)), 8, 'up');
  shell(lump, stations, (a) => shade(COLORS.dark, 1.0 + 0.5 * (Math.sin(a) + 1) * 0.5), 8, 'down');
  // A small beak under the nose.
  lump.loft(blobRings(at(0, 0.62, zOf(1.56)), [0.075, 0.045, 0.09], 2, shade(COLORS.dark, 1.1)), 8);
  // The flank stripe: a crisp red patch following each side at mid-height, 6 cm tall.
  for (const side of [-1, 1]) {
    const grid: V3[][] = [];
    for (let i = 0; i <= 6; i++) {
      const x = 1.52 - (0.4 * i) / 6;
      const { top, bottom, hw } = fairingAt(x);
      const mid = (top + bottom) / 2;
      const ry = (top - bottom) / 2;
      const row: V3[] = [-0.03, 0.03].map((dy) =>
        at(side * (hw * k * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2)) + 0.008), mid + dy, zOf(x)),
      );
      grid.push(row);
    }
    lump.patch(grid, () => COLORS.stripe, [side, 0, 0]);
  }
  return lump;
}

/** The tank: a flat-topped hump from x 0.62 to 1.10, white above a hard edge and dark below, 0.36 at its widest. */
function tankLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.12 * rig.style;
  const stations = [
    [1.12, 0.97, 0.64, 0.12],
    [1.05, 0.96, 0.62, 0.17],
    [0.95, 0.945, 0.6, 0.18],
    [0.82, 0.94, 0.6, 0.18],
    [0.72, 0.91, 0.62, 0.15],
    [0.64, 0.86, 0.66, 0.12],
    [0.6, 0.84, 0.76, 0.08],
  ].map(([x, t, b, w]) => [x!, t!, b!, w! * k] as const);
  shell(lump, stations, (a) => shade(COLORS.white, 0.86 + 0.18 * Math.sin(a)), 8, 'up');
  shell(lump, stations, (a) => shade(COLORS.dark, 1.0 + 0.4 * (Math.sin(a) + 1) * 0.5), 8, 'down');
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
 * The windscreen: a smoke-gray trapezoid plate (0.45 wide at the base, 0.36 at the top, 4 cm
 * thick) rising 55 to 65 degrees from the fairing top, with a thin darker edge.
 */
function screenLump(): Lump {
  const lump = new Lump();
  const [bx, by] = MOTO.anchors.screenBase;
  const [tx, ty] = MOTO.anchors.screenTop;
  const base = at(0, by, zOf(bx));
  const top = at(0, ty, zOf(tx));
  const length = Math.hypot(top[1] - base[1], top[2] - base[2]);
  const dy = (top[1] - base[1]) / length;
  const dz = (top[2] - base[2]) / length;
  const squareish = (a: number): readonly [number, number] => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** 0.25, Math.sign(s) * Math.abs(s) ** 0.25];
  };
  const ring = (t: number, hw: number, pole = false): Ring => ({
    c: at(0, base[1] + (top[1] - base[1]) * t, base[2] + (top[2] - base[2]) * t),
    u: at(pole ? 0 : hw, 0, 0),
    v: at(0, pole ? 0 : dz * 0.02, pole ? 0 : -dy * 0.02),
    // The plate's faces are smoke gray, lighter toward the top; its thin side edges a darker gray.
    color: (a: number) =>
      Math.abs(Math.cos(a)) > 0.9 ? SCREEN_EDGE : mix(SCREEN_SMOKE, SCREEN_SMOKE_TOP, t),
    shape: squareish,
  });
  lump.loft(
    [ring(0, 0.225, true), ring(0, 0.225), ring(0.5, 0.2025), ring(1, 0.18), ring(1, 0.18, true)],
    12,
  );
  return lump;
}

/** The seat: a dished rider seat, a 5 cm step up to the pillion pad. */
function seatLump(): Lump {
  const lump = new Lump();
  const stations: [number, number, number][] = [
    [0.7, 0.83, 0.1],
    [0.62, 0.835, 0.15],
    [0.42, 0.81, 0.19],
    [0.31, 0.815, 0.19],
    [0.245, 0.835, 0.17],
    [0.225, 0.86, 0.17],
    [0.1, 0.865, 0.17],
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
  box(lump, at(0, 0.42, zOf(0.91)), [0.19 * k, 0.2, 0.31], graded(ENGINE, 1.3, 0.8), 0.04, 1, 8); // x 0.60 to 1.22
  box(lump, at(0, 0.43, zOf(0.46)), [0.14 * k, 0.15, 0.16], graded(CASE, 1.2, 0.8), 0.03, 1, 8); // gearbox x 0.30 to 0.62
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
      6,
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
      6,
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
    lump.loft(blobRings(at(x * 0.33, 1.2, zOf(1.17)), [0.12, 0.08, 0.02], 4, 0x15161a), 6);
  }
  return lump;
}

/** The lights: twin-eye headlights on the nose, a red tail bar, a white plate hanging low on a dark mudguard. */
function lightsLump(): Lump {
  const lump = new Lump();
  const [lx, ly] = MOTO.anchors.headlights;
  for (const x of [-1, 1]) {
    // A dark rim round a paler lens: the darkest, most readable shapes on the nose.
    lump.loft(blobRings(at(x * 0.11, ly, zOf(lx + 0.038)), [0.065, 0.055, 0.03], 4, HEAD_DARK), 8);
    lump.loft(blobRings(at(x * 0.11, ly, zOf(lx + 0.05)), [0.043, 0.037, 0.026], 2, 0xcfdde8), 8);
  }
  // The tail bar: 0.35 wide and stylized tall, red, on the dark panel below the top box.
  const [tx, ty] = MOTO.anchors.tailLight;
  lump.loft(blobRings(at(0, ty, zOf(tx - 0.045)), [0.175, 0.04, 0.02], 2, TAIL_RED), 10);
  // The plate: a white block 0.52 x 0.11, plain, hanging low at the end of the mudguard.
  const z = zOf(-0.478);
  lump.patch(
    [
      [at(-0.26, 0.54, z), at(0.26, 0.54, z)],
      [at(-0.26, 0.65, z), at(0.26, 0.65, z)],
    ],
    () => PLATE,
    [0, 0, 1],
  );
  return lump;
}

/** The dark tail bodywork under the pillion seat, a dark panel behind the tail bar and a dark mudguard. */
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
  // The panel the tail bar sits on, under the top box, and the mudguard the plate hangs from.
  const z = zOf(-0.46);
  lump.patch(
    [
      [at(-0.23, 0.7, z), at(0.23, 0.7, z)],
      [at(-0.23, 0.9, z), at(0.23, 0.9, z)],
    ],
    () => COLORS.tail,
    [0, 0, 1],
  );
  lump.loft(blobRings(at(0, 0.6, zOf(-0.37)), [0.19, 0.03, 0.115], 2, COLORS.tail), 8);
  return lump;
}

/**
 * Two hard panniers (0.30 square from the rear, 0.95 across, slightly tapered to the rear, x -0.42 to 0.12) and a
 * top box on its rack over the tail, 0.5 wide, all warm off-white above with dark bases.
 */
function luggageLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = 1 + 0.06 * rig.style;
  const paint = (a: number): number => {
    const s = Math.sin(a);
    return s < -0.3 ? shade(COLORS.dark, 1.1) : shade(COLORS.luggage, 0.9 + 0.14 * s);
  };
  const rear = shade(COLORS.dark, 1.2);
  for (const x of [-1, 1]) {
    // Not running far past the rear tire: x -0.42 to 0.12, with a dark rear face.
    box(
      lump,
      at(x * 0.325 * k, 0.57, zOf(-0.15)),
      [0.15 * k, 0.165, 0.27],
      paint,
      0.03,
      0.9,
      8,
      rear,
    );
  }
  box(lump, at(0, 1.06, zOf(-0.325)), [0.24 * k, 0.18, 0.25], paint, 0.04, 0.94, 8, rear);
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
  // Mounted at the rear corner of the top box, leaning back.
  rod(lump, at(0.2, 1.22, zOf(-0.54)), at(0.2, 1.78, zOf(-0.62)), 0.01, 0x1a1b20, 5);
  return lump;
}

/** The foot pegs: short bars the boots rest on. */
function pegsLump(): Lump {
  const lump = new Lump();
  // The grab rail behind the pillion pad.
  const railZ = zOf(0.0);
  rod(lump, at(-0.2, 0.91, railZ), at(0.2, 0.91, railZ), 0.014, 0x8a8e96, 6);
  for (const x of [-1, 1])
    rod(lump, at(x * 0.2, 0.91, railZ), at(x * 0.2, 0.8, railZ - 0.05), 0.014, 0x8a8e96, 6);
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.17, PEG[1], PEG[2]), at(x * 0.32, PEG[1], PEG[2]), 0.014, 0x8a8e96, 6);
    const [px, py] = MOTO.anchors.pillionPegs;
    rod(lump, at(x * 0.2, py, zOf(px)), at(x * 0.34, py, zOf(px)), 0.014, 0x8a8e96, 6);
  }
  return lump;
}

/** The torso radius at fraction t of its height: [front-back, side to side] half-extents, a box with a 10% taper. */
function torsoRadii(t: number, C: number): [number, number] {
  const depth: [number, number][] = [
    [0, 0.15],
    [0.25, 0.15],
    [0.5, 0.16],
    [0.85, 0.165],
    [1, 0.12],
  ];
  const width: [number, number][] = [
    [0, 0.19],
    [0.25, 0.195],
    [0.5, 0.22],
    [0.85, 0.26],
    [1, 0.22],
  ];
  const at1 = (table: [number, number][]): number => {
    for (let k = 0; k + 1 < table.length; k++) {
      const [t0, v0] = table[k]!;
      const [t1, v1] = table[k + 1]!;
      if (t <= t1) return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
    return table[table.length - 1]![1];
  };
  return [at1(depth), at1(width) * C];
}

/**
 * A rider's torso from the hip to the shoulder: a box-like jacket 0.52 tall, silver bands at the
 * given fractions of its height, an optional dark yoke over the shoulders.
 */
function torsoLump(
  lump: Lump,
  hip: V3,
  shoulder: V3,
  jacket: number,
  bands: readonly (readonly [number, number])[],
  yoke: number | null,
  C: number,
): void {
  const edge = 0.007;
  const ts = new Set<number>([0, 0.25, 0.5, 0.85, 1]);
  for (const [a, b] of bands) [a - edge, a, (a + b) / 2, b, b + edge].forEach((t) => ts.add(t));
  if (yoke !== null) [0.865, 0.88].forEach((t) => ts.add(t));
  const colorAt = (t: number): number => {
    if (bands.some(([a, b]) => t >= a - 1e-6 && t <= b + 1e-6)) return SILVER_BAND;
    return yoke !== null && t >= 0.879 ? yoke : jacket;
  };
  const stops = [...ts]
    .sort((p, q) => p - q)
    .map((t) => ({ t, r: torsoRadii(t, C), color: colorAt(t) }));
  lump.loft(tubeRings(hip, shoulder, stops, { start: true, end: 'dome' }), 8);
}

/** An arm in a jacket sleeve with a silver band on the upper arm and one on the forearm, a black glove and a chunky fist. */
function armLump(
  lump: Lump,
  shoulder: V3,
  elbow: V3,
  hand: V3,
  jacket: number,
  L: number,
  rig: RoundRig,
): void {
  const R = MOTO.limbs;
  lump.loft(
    tubeRings(
      shoulder,
      elbow,
      [
        { t: 0, r: (R.upperArm + 0.004) * L, color: jacket },
        { t: 0.4, r: R.upperArm * L, color: jacket },
        { t: 0.44, r: R.upperArm * L, color: SILVER_BAND },
        { t: 0.6, r: R.upperArm * L, color: SILVER_BAND },
        { t: 0.64, r: R.upperArm * L, color: jacket },
        { t: 1, r: (R.upperArm - 0.004) * L, color: jacket },
      ],
      { start: 'dome' },
    ),
    6,
  );
  ball(lump, elbow, (R.upperArm - 0.002) * L, jacket, 6, 2);
  lump.loft(
    tubeRings(elbow, hand, [
      { t: 0, r: R.forearm * L, color: jacket },
      { t: 0.3, r: R.forearm * L, color: jacket },
      { t: 0.34, r: R.forearm * L, color: SILVER_BAND },
      { t: 0.5, r: R.forearm * L, color: SILVER_BAND },
      { t: 0.54, r: R.forearm * L, color: jacket },
      { t: 0.8, r: (R.forearm - 0.004) * L, color: jacket },
      { t: 0.84, r: (R.forearm + 0.004) * L, color: GLOVE },
      { t: 1, r: (R.forearm + 0.004) * L, color: GLOVE },
    ]),
    6,
  );
  lump.loft(blobRings(hand, [0.052 * rig.hand, 0.055 * rig.hand, 0.09 * rig.hand], 2, GLOVE), 6);
}

/** A leg in dark trousers: a thick thigh, a knee armor ball, a shin, a boot. */
function legLump(
  lump: Lump,
  hip: V3,
  knee: V3,
  ankle: V3,
  sole: V3,
  L: number,
  rig: RoundRig,
): void {
  const R = MOTO.limbs;
  lump.loft(
    tubeRings(hip, knee, [
      { t: 0, r: (R.thigh + 0.01) * L, color: PANTS },
      { t: 0.5, r: (R.thigh + 0.005) * L, color: PANTS },
      { t: 1, r: (R.thigh - 0.02) * L, color: PANTS },
    ]),
    8,
  );
  ball(lump, knee, 0.085 * L, PANTS, 6, 2);
  lump.loft(
    tubeRings(knee, ankle, [
      { t: 0, r: (R.shin + 0.006) * L, color: PANTS },
      { t: 1, r: (R.shin - 0.01) * L, color: BOOT },
    ]),
    6,
  );
  // The boot: 0.30 long, 0.12 wide, 0.22 tall, black, flat on the peg.
  lump.loft(
    blobRings(
      at(sole[0], sole[1] + 0.1, sole[2] - 0.03),
      [0.06 * rig.shoe, 0.1 * rig.shoe, 0.15 * rig.shoe],
      2,
      BOOT,
    ),
    6,
  );
}

/** The pilot's static body: a bulky hi-vis jacket, arms to chunky gloves on the grips, thick thighs and boots on the pegs. */
function driverLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  // Toy: a hotter jacket so the rider reads from the chase camera.
  const jacket = mix(HIVIS, 0xfff200, rig.style);
  const [hx, hy, hz] = MOTO.hip;
  const [, sy, sz] = MOTO.shoulder;
  // The seat: pants round the hips, under the jacket's hem.
  lump.loft(blobRings(at(0, hy - 0.04, hz + 0.01), [0.2 * C, 0.1, 0.16], 2, PANTS), 8);
  torsoLump(lump, at(hx, hy, hz), at(0, sy, sz), jacket, BANDS, YOKE, C);
  // A plain dark rectangular back panel between the bands (no mark).
  const t0 = 0.46;
  const t1 = 0.6;
  const back = (t: number, x: number): V3 => {
    const [depth, width] = torsoRadii(t, C);
    const lean = Math.atan2(hz - sz, sy - hy);
    const y = hy + (sy - hy) * t + Math.sin(lean) * depth;
    const z =
      hz + (sz - hz) * t + Math.cos(lean) * depth * Math.sqrt(Math.max(0, 1 - (x / width) ** 2));
    return at(x, y, z + 0.004);
  };
  lump.patch(
    [t0, t1].map((t) => [-0.1, 0, 0.1].map((x) => back(t, x))),
    () => 0x1a1a1f,
    [0, 0, 1],
  );
  for (const x of [-1, 1]) {
    const mirror = (p: V3): V3 => at(x * p[0], p[1], p[2]);
    armLump(
      lump,
      mirror(MOTO.arm.shoulder),
      mirror(MOTO.arm.elbow),
      mirror(MOTO.arm.hand),
      jacket,
      L,
      rig,
    );
    legLump(
      lump,
      mirror(MOTO.leg.hip),
      mirror(MOTO.leg.knee),
      mirror(MOTO.leg.ankle),
      at(x * MOTO.peg[0], MOTO.peg[1], MOTO.peg[2]),
      L,
      rig,
    );
  }
  return lump;
}

/**
 * A full-face helmet (the reference shell 0.30 long, 0.235 wide, 0.27 high, stylized 1.3 times): a
 * rounded egg widest in its rear third, a dark visor band wrapping across the front, a chin bar,
 * white, with a dark neck roll under it. Lofted back to front so nothing pinches at the crown.
 */
function helmetLump(rig: RoundRig): Lump {
  const lump = new Lump();
  // 1.1 times real; the style dial adds at most another 20% (1.21 times at 0.5, 1.32 at 1).
  const sc = 1.1 * (1 + 0.2 * rig.style);
  const H = 0.27 * sc;
  // From the rear: distance s, top and bottom as fractions of H, half-width.
  const stations: [number, number, number, number][] = [
    [0.03, 0.75, 0.2, 0.085],
    [0.1, 0.95, 0.06, 0.1125],
    [0.15, 1.0, 0.02, 0.1175],
    [0.21, 0.94, 0.01, 0.112],
    [0.255, 0.85, 0.03, 0.1],
    [0.29, 0.7, 0.14, 0.078],
    [0.325, 0.4, 0.18, 0.04],
  ];
  const ring = (s: number, top: number, bottom: number, hw: number, pole = false): Ring => {
    const mid = ((top + bottom) / 2) * H;
    const ry = ((top - bottom) / 2) * H;
    return {
      c: at(0, mid, (0.15 - s) * sc * 0.9),
      u: at(pole ? 0 : hw * sc, 0, 0),
      v: at(0, pole ? 0 : ry, 0),
      color: (a: number) => {
        const y = mid + Math.sin(a) * ry;
        // The visor: a dark aperture across the front, wrapping a little round each side.
        if (s >= 0.22 && y > 0.38 * H && y < 0.74 * H) return COLORS.visor;
        return shade(COLORS.helmet, 0.88 + 0.12 * ((Math.sin(a) + 1) / 2));
      },
    };
  };
  const first = stations[0]!;
  const last = stations[stations.length - 1]!;
  lump.loft(
    [
      ring(first[0] - 0.012, first[1], first[2], first[3], true),
      ...stations.map(([s, t, b, w]) => ring(s, t, b, w)),
      ring(last[0] + 0.012, last[1], last[2], last[3], true),
    ],
    10,
  );
  // The dark neck roll under the shell.
  lump.loft(
    blobRings(at(0, 0.012 * sc, 0.0), [0.1 * sc, 0.012 * sc, 0.1 * sc], 2, COLORS.collar),
    8,
  );
  return lump;
}

/** The passenger's hip on the pillion pad (relative to which the upper body turns about 25 degrees). */
const PASSENGER = {
  hip: at(0, 0.97, zOf(0)),
  turn: 0.44,
  jacket: 0xc8302a,
};
const PASSENGER_LEAN = (-4 * Math.PI) / 180; // upright, leaning a touch forward so the helmets sit 0.47 apart

/** Everything of the passenger relative to the hip, in the frame before the upper body turns. */
function passengerFrame(): { shoulder: V3; helmetPivot: V3; railHand: V3; raisedHand: V3 } {
  const up = 0.52 * Math.cos(PASSENGER_LEAN);
  const back = 0.52 * Math.sin(PASSENGER_LEAN);
  const shoulder = at(0, up, back);
  // The right hand on the grab rail behind the pad (in the turned frame, so it is turned back).
  const rail = new Vector3(
    0.19,
    0.91 - PASSENGER.hip[1],
    zOf(0.0) - PASSENGER.hip[2],
  ).applyAxisAngle(new Vector3(0, 1, 0), -PASSENGER.turn);
  return {
    shoulder,
    helmetPivot: at(0, up + 0.09, back),
    railHand: at(rail.x, rail.y, rail.z),
    raisedHand: at(-0.3, up - 0.2, back - 0.3),
  };
}

/** The passenger's torso, arms and gloves, in a frame at the hip (the group turns them). */
function passengerBodyLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const C = rig.chunkX;
  const { shoulder, railHand, raisedHand } = passengerFrame();
  const jacket = PASSENGER.jacket;
  // Narrower shoulders than the pilot's (0.46 against 0.54), so his show either side from behind.
  torsoLump(lump, at(0, 0, 0), shoulder, jacket, [[0.4, 0.62]], null, C * 0.88);
  const rightShoulder = at(0.176, shoulder[1], shoulder[2]);
  const leftShoulder = at(-0.176, shoulder[1], shoulder[2]);
  armLump(
    lump,
    rightShoulder,
    joint(rightShoulder, railHand, 0.34, 0.31, at(0.6, -1, 0)),
    railHand,
    jacket,
    L,
    rig,
  );
  armLump(
    lump,
    leftShoulder,
    joint(leftShoulder, raisedHand, 0.34, 0.31, at(-0.6, -1, 0.2)),
    raisedHand,
    jacket,
    L,
    rig,
  );
  return lump;
}

/** The passenger's seat and legs: knees high, boots on the pillion pegs, static (the upper body turns). */
function passengerLegsLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const [px, py] = MOTO.anchors.pillionPegs;
  lump.loft(
    blobRings(
      at(0, PASSENGER.hip[1] - 0.04, PASSENGER.hip[2] + 0.01),
      [0.2 * rig.chunkX, 0.1, 0.16],
      2,
      PANTS,
    ),
    8,
  );
  for (const x of [-1, 1]) {
    const hip = at(x * 0.15, PASSENGER.hip[1], PASSENGER.hip[2]);
    const ankle = at(x * 0.21, py + 0.1, zOf(px) + 0.02);
    const knee = joint(hip, ankle, 0.42, 0.36, at(x * 0.6, 0.5, -1));
    legLump(lump, hip, knee, ankle, at(x * 0.2, py, zOf(px)), L, rig);
  }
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

  // The passenger: legs fixed on the pad and pegs, the upper body turned about 25 degrees to watch
  // the race (one hand on the grab rail, the other forearm raised).
  mesh(passengerLegsLump(rig), lean, 'passenger legs', rig.style);
  const passenger = new Group();
  passenger.name = 'passenger';
  passenger.position.set(PASSENGER.hip[0], PASSENGER.hip[1], PASSENGER.hip[2]);
  passenger.rotation.y = PASSENGER.turn;
  mesh(passengerBodyLump(rig), passenger, 'passenger body', rig.style);
  const headPivot = new Group();
  headPivot.position.set(...passengerFrame().helmetPivot);
  mesh(helmetLump(rig), headPivot, 'passenger helmet', rig.style);
  passenger.add(headPivot);
  lean.add(passenger);

  // The pilot's helmet turns about the neck to glare.
  const ref = new Group();
  ref.position.set(0, 1.49, 0.24);
  mesh(helmetLump(rig), ref, 'ref', rig.style);
  lean.add(ref);

  const beacon = new MeshBasicMaterial({ color: PALETTE.beacon });
  // A small round amber dome (8 cm) on the top box lid.
  const light = new Lump();
  light.loft(blobRings(at(0, 0, 0), [0.04, 0.04, 0.04], 3, 0xffffff, 0, Math.PI / 2), 12);
  const lamp = new Mesh(light.build(), beacon);
  lamp.name = 'beacon lamp';
  lamp.position.set(0, 1.24, zOf(-0.325));
  lean.add(lamp);

  root.add(blobShadow(0.8, 1.9));
  return { root, lean, ref, beacon };
}
