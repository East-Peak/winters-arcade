import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Lump, type Ring } from './lump';
import { shade } from './riderRound';
import {
  blob,
  bodyPaint,
  edgeBand,
  fender,
  flankBand,
  hull,
  pane,
  sidePane,
  rbox,
  stick,
  topAt,
  wheel,
  well,
  type Station,
  type WheelSpec,
} from './vehicleKit';

/*
 * The four freeway vehicles, built like the referee's motorbike: smooth lofted hulls, panes of dark
 * glass on them, rounded lamps and bumpers, fat tires on bright rims. Each is two lumps: the
 * `body` (neutral grays that take the car's instance color) and the `detail` (glass, tires,
 * lights, trim: the same on every car). Facing +x, wheels on y = 0, centered on the middle.
 */

export type VehicleKind = 'sedan' | 'pickup' | 'van' | 'truck';
export const KINDS: readonly VehicleKind[] = ['sedan', 'pickup', 'van', 'truck'];

/** The real sizes the models are held to, metres (a truck's load is its height). */
export const SIZES: Record<VehicleKind, { length: number; width: number; height: number }> = {
  sedan: { length: 4.3, width: 1.8, height: 2.07 },
  pickup: { length: 4.9, width: 1.9, height: 1.8 },
  van: { length: 4.8, width: 1.95, height: 2.25 },
  truck: { length: 8.4, width: 2.6, height: 3.0 },
};

const GLASS = 0x2a323b;
const HEAD = 0xf6efc8;
const TAIL = 0xd2352b;
const BUMPER = 0x4b4e55;
const CHROME = 0xc8ccd3;
const TRIM = 0x1d1f24;
const CHASSIS = 0x303137;
const HAY = 0xd8b64e;
const ROPE = 0x7a5c2a;
const WOOD = 0x9b7a4a;
const TOMATO = 0xc23a2b;
const DECK = 0x6a5b48;
const RACK = 0x55585f;
const KAYAK = 0xee6a1f;
const KAYAK_HULL = 0xb64a14;
const LADDER = 0x4b5058;
const STRIPE = 0xf2eee2;
const TANK = 0x7a8089;
const STRAP = 0x1d1f24;
const FENDER = 0x3a3c42;
const DRIVER = 0x4d3b30;
const FUR = 0xc2905a;
const EAR = 0x4b3524;
/** The lower band of the paint: a paler, grayer, darker cousin of the car's color. */
const LOWER = shade(0xffffff, 0.8);

export interface VehicleShape {
  /** The part that takes the car's color. */
  readonly body: Lump;
  /** Glass, tires, lights, trim: the same on every car. */
  readonly detail: Lump;
  readonly wheels: readonly WheelSpec[];
  /** The wheel arches (center and radius) the wheels sit in. */
  readonly arches: readonly { x: number; y: number; z: number; r: number }[];
  /** Length along x, metres. */
  readonly length: number;
}

class Build {
  readonly body = new Lump();
  readonly detail = new Lump();
  readonly wheels: WheelSpec[] = [];

  /** Wheels at the given places, each in a well painted on the `flank` hull when there is one. */
  wheelsAt(specs: readonly WheelSpec[], flank?: { stations: readonly Station[]; e: number }): void {
    for (const s of specs) {
      this.wheels.push(s);
      wheel(this.detail, s);
      if (flank) well(this.detail, flank.stations, flank.e, s);
    }
  }

  /** A lamp pair: `at` is the right one, mirrored across z. */
  pair(fn: (side: number) => void): void {
    for (const side of [-1, 1]) fn(side);
  }

  shape(length: number): VehicleShape {
    return {
      body: this.body,
      detail: this.detail,
      wheels: this.wheels,
      arches: this.wheels.map((w) => ({ x: w.x, y: w.y, z: w.z, r: w.r * 1.17 })),
      length,
    };
  }
}

/** Both side windows of a run of a hull, between two heights. */
function sideGlass(
  b: Build,
  st: readonly Station[],
  e: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  steps: readonly [number, number] = [4, 2],
): void {
  for (const side of [1, -1] as const)
    sidePane(b.detail, st, e, x0, x1, y0, y1, side, GLASS, steps);
}

/** Thin dark lines down the flank (door gaps) at the given x, from `lo` to `hi`. */
function doorLines(b: Build, xs: readonly number[], lo: number, hi: number, hw: number): void {
  for (const x of xs) {
    for (const side of [-1, 1]) {
      stick(b.detail, [x, lo, side * (hw + 0.004)], [x, hi, side * (hw + 0.004)], 0.007, TRIM, 3);
    }
  }
}

/** The two-step paint: the lower band under the door line, and a light strip along the shoulder. */
function twoTone(
  b: Build,
  st: readonly Station[],
  e: number,
  x0: number,
  x1: number,
  door: number,
  shoulder: readonly [number, number],
): void {
  for (const side of [1, -1] as const) {
    flankBand(b.body, st, e, x0, x1, 0, door, side, LOWER, 0.5, { lift: 0.01 });
    flankBand(b.body, st, e, x0, x1, shoulder[0], shoulder[1], side, 0xffffff, 0.62, {
      lift: 0.01,
    });
  }
}

/** A driver's head and shoulders, dark on the windshield's left side (the car faces +x, its left is -z). */
function driver(b: Build, st: readonly Station[], e: number, x: number, z: number): void {
  const head = topAt(st, e, x - 0.05, z, 0.01);
  const body = topAt(st, e, x + 0.08, z, 0.0);
  blob(b.detail, head, [0.085, 0.06, 0.075], DRIVER, 8, 3);
  blob(b.detail, body, [0.1, 0.045, 0.2], DRIVER, 8, 3);
}

/** A kayak on two roof bars: a lofted hull with upturned ends and a dark cockpit. */
function kayak(b: Build, cx: number, seat: number, length: number): void {
  const half = length / 2;
  const station = (t: number): Ring => {
    // t from -1 (stern) to 1 (bow): beam swells in the middle, the ends lift and narrow.
    const w = 0.27 * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.2)) + 0.01;
    const lift = 0.2 * Math.abs(t) ** 3;
    return {
      c: [cx + t * half, seat + 0.11 + lift, 0],
      u: [0, 0, w],
      v: [0, 0.11, 0],
      color: (a: number) => (Math.sin(a) > -0.2 ? KAYAK : KAYAK_HULL),
    };
  };
  const ts = [-1, -0.82, -0.55, -0.2, 0.2, 0.55, 0.82, 1];
  const pole = (t: number): Ring => ({ ...station(t), u: [0, 0, 0], v: [0, 0, 0] });
  b.detail.loft([pole(-1.04), ...ts.map(station), pole(1.04)], 10);
  // The cockpit: a dark oval laid in the deck, with its coaming.
  blob(b.detail, [cx, seat + 0.2, 0], [0.34, 0.03, 0.17], TRIM, 10, 2);
}

function sedan(): VehicleShape {
  const b = new Build();
  const tub: Station[] = [
    { x: -2.05, bottom: 0.42, top: 0.84, hw: 0.64 },
    { x: -2.0, bottom: 0.3, top: 0.97, hw: 0.82 },
    { x: -1.75, bottom: 0.26, top: 1.0, hw: 0.88 },
    { x: -1.0, bottom: 0.25, top: 0.99, hw: 0.89 },
    { x: 0.3, bottom: 0.25, top: 0.97, hw: 0.89 },
    { x: 1.2, bottom: 0.26, top: 0.93, hw: 0.88 },
    { x: 1.82, bottom: 0.28, top: 0.82, hw: 0.85 },
    { x: 2.03, bottom: 0.36, top: 0.7, hw: 0.76 },
  ];
  hull(b.body, tub, { paint: bodyPaint, e: 0.3 });
  twoTone(b, tub, 0.3, -1.95, 1.9, 0.62, [0.84, 0.92]);
  const roof: Station[] = [
    { x: -1.5, bottom: 0.9, top: 1.0, hw: 0.62 },
    { x: -1.37, bottom: 0.9, top: 1.34, hw: 0.73 },
    { x: -1.05, bottom: 0.9, top: 1.55, hw: 0.78 },
    { x: -0.6, bottom: 0.9, top: 1.6, hw: 0.78 },
    { x: 0.2, bottom: 0.9, top: 1.6, hw: 0.78 },
    { x: 0.62, bottom: 0.9, top: 1.54, hw: 0.77 },
    { x: 0.95, bottom: 0.9, top: 1.33, hw: 0.75 },
    { x: 1.2, bottom: 0.9, top: 1.04, hw: 0.69 },
  ];
  hull(b.body, roof, { paint: bodyPaint, e: 0.5 });
  edgeBand(b.body, roof, 0.5, -1.0, 0.55, [1.0, 1.22], 0xffffff, 0.62);
  sideGlass(b, roof, 0.5, 0.08, 0.86, 1.04, 1.62);
  sideGlass(b, roof, 0.5, -1.15, -0.18, 1.04, 1.62);
  pane(b.detail, roof, 0.5, 0.66, 1.2, [0.85, 2.29], GLASS, [0.5, 1, 0], [4, 4], 0.014);
  pane(b.detail, roof, 0.5, -1.5, -1.15, [0.85, 2.29], GLASS, [-0.5, 1, 0], [3, 4], 0.014);
  driver(b, roof, 0.5, 0.82, -0.36);
  // The memorable bit: a kayak sitting on the roof bars.
  for (const x of [-0.55, 0.15]) {
    stick(b.detail, [x, 1.63, -0.62], [x, 1.63, 0.62], 0.025, TRIM, 4);
  }
  kayak(b, -0.2, 1.64, 2.4);
  // Mirrors on the doors, body colored.
  b.pair((s) => blob(b.body, [0.95, 1.0, s * 0.86], [0.06, 0.06, 0.07], 0xffffff));
  // Bumpers, grille, lamps.
  rbox(b.detail, [2.05, 0.42, 0], [0.09, 0.12, 0.84], BUMPER, { bevel: 0.05 });
  rbox(b.detail, [-2.05, 0.42, 0], [0.09, 0.12, 0.84], BUMPER, { bevel: 0.05 });
  rbox(b.detail, [2.08, 0.6, 0], [0.04, 0.05, 0.27], TRIM, { lite: true });
  b.pair((s) => {
    blob(b.detail, [1.98, 0.76, s * 0.6], [0.08, 0.08, 0.19], HEAD);
    rbox(b.detail, [-2.07, 0.88, s * 0.62], [0.04, 0.07, 0.2], TAIL, { lite: true });
  });
  doorLines(b, [-1.1, -0.1, 0.9], 0.34, 0.94, 0.89);
  b.wheelsAt(
    [-1.35, 1.35].flatMap((x) => [-0.78, 0.78].map((z) => ({ x, y: 0.35, z, r: 0.35, w: 0.25 }))),
    { stations: tub, e: 0.3 },
  );
  return b.shape(4.3);
}

function pickup(load: boolean): VehicleShape {
  const b = new Build();
  const front: Station[] = [
    { x: -0.42, bottom: 0.32, top: 1.02, hw: 0.9 },
    { x: 0.2, bottom: 0.31, top: 1.04, hw: 0.92 },
    { x: 1.2, bottom: 0.31, top: 1.0, hw: 0.93 },
    { x: 1.95, bottom: 0.32, top: 0.96, hw: 0.91 },
    { x: 2.3, bottom: 0.38, top: 0.84, hw: 0.84 },
  ];
  hull(b.body, front, { paint: bodyPaint, e: 0.3, cap: [0.02, 0.05] });
  const bedTub: Station[] = [
    { x: -2.38, bottom: 0.36, top: 0.96, hw: 0.84 },
    { x: -2.3, bottom: 0.32, top: 1.0, hw: 0.9 },
    { x: -1.2, bottom: 0.32, top: 1.0, hw: 0.92 },
    { x: -0.5, bottom: 0.32, top: 1.0, hw: 0.92 },
  ];
  hull(b.body, bedTub, { paint: bodyPaint, e: 0.3, cap: [0.04, 0] });
  const cab: Station[] = [
    { x: -0.55, bottom: 0.95, top: 1.62, hw: 0.78 },
    { x: -0.45, bottom: 0.95, top: 1.76, hw: 0.82 },
    { x: 0.1, bottom: 0.95, top: 1.79, hw: 0.84 },
    { x: 0.5, bottom: 0.95, top: 1.74, hw: 0.84 },
    { x: 0.82, bottom: 0.95, top: 1.5, hw: 0.82 },
    { x: 1.08, bottom: 0.95, top: 1.12, hw: 0.76 },
  ];
  hull(b.body, cab, { paint: bodyPaint, e: 0.5 });
  twoTone(b, front, 0.3, -0.35, 2.2, 0.66, [0.88, 0.96]);
  twoTone(b, bedTub, 0.3, -2.3, -0.5, 0.66, [0.88, 0.96]);
  sideGlass(b, cab, 0.5, -0.3, 0.8, 1.14, 1.8);
  pane(b.detail, cab, 0.5, 0.58, 1.12, [0.85, 2.29], GLASS, [0.5, 1, 0], [3, 4], 0.012);
  pane(b.detail, cab, 0.5, -0.56, -0.44, [0.95, 2.19], GLASS, [-1, 0.3, 0], [1, 3], 0.012);
  driver(b, cab, 0.5, 0.78, -0.3);
  // The bed: a floor, walls with rounded caps, a headboard and a tailgate.
  rbox(b.detail, [-1.45, 0.98, 0], [0.98, 0.03, 0.82], CHASSIS, { lite: true });
  b.pair((s) =>
    rbox(b.body, [-1.5, 1.2, s * 0.88], [0.95, 0.24, 0.06], 0xffffff, { bevel: 0.05, e: 0.5 }),
  );
  rbox(b.body, [-0.62, 1.22, 0], [0.06, 0.26, 0.86], 0xffffff, { bevel: 0.05, e: 0.5 });
  rbox(b.body, [-2.4, 1.2, 0], [0.06, 0.24, 0.9], 0xffffff, { bevel: 0.05, e: 0.5 });
  if (load) {
    // Hay bales, a rope round each, and one stacked on top.
    const bale = (x: number, y: number, z: number): void => {
      rbox(b.detail, [x, y, z], [0.48, 0.2, 0.36], HAY, { bevel: 0.09, e: 0.6 });
      stick(b.detail, [x, y + 0.18, z - 0.37], [x, y + 0.18, z + 0.37], 0.014, ROPE, 3);
    };
    bale(-1.15, 1.2, 0.4);
    bale(-1.95, 1.2, 0.4);
    bale(-1.95, 1.2, -0.4);
    bale(-1.55, 1.6, 0);
    // A dog riding on the bales: head, snout and ears up over the headboard.
    blob(b.detail, [-0.95, 1.58, 0.32], [0.14, 0.17, 0.12], FUR, 8, 2);
    blob(b.detail, [-0.9, 1.8, 0.32], [0.14, 0.12, 0.115], FUR, 8, 2);
    blob(b.detail, [-0.74, 1.76, 0.32], [0.1, 0.065, 0.065], EAR, 8, 2);
    for (const dz of [-0.1, 0.1])
      blob(b.detail, [-0.97, 1.96, 0.32 + dz], [0.045, 0.11, 0.05], EAR, 6, 2);
  }
  // Chrome bumpers, a grille, round lamps, tail lamps.
  rbox(b.detail, [2.4, 0.5, 0], [0.09, 0.12, 0.9], CHROME, { bevel: 0.05 });
  rbox(b.detail, [-2.44, 0.5, 0], [0.07, 0.11, 0.88], CHROME, { bevel: 0.04 });
  rbox(b.detail, [2.33, 0.72, 0], [0.04, 0.09, 0.3], TRIM, { lite: true });
  b.pair((s) => {
    blob(b.detail, [2.26, 0.86, s * 0.66], [0.08, 0.1, 0.17], HEAD);
    rbox(b.detail, [-2.44, 0.98, s * 0.8], [0.03, 0.06, 0.1], TAIL, { lite: true });
    blob(b.body, [0.9, 1.3, s * 0.88], [0.06, 0.08, 0.07], 0xffffff);
  });
  doorLines(b, [-0.24, 0.86], 0.4, 1.0, 0.93);
  for (const [x, stations] of [
    [-1.55, bedTub],
    [1.55, front],
  ] as const) {
    b.wheelsAt(
      [-0.8, 0.8].map((z) => ({ x, y: 0.4, z, r: 0.4, w: 0.3 })),
      { stations, e: 0.3 },
    );
  }
  return b.shape(4.9);
}

function van(): VehicleShape {
  const b = new Build();
  const shell: Station[] = [
    { x: -2.34, bottom: 0.44, top: 1.82, hw: 0.86 },
    { x: -2.3, bottom: 0.3, top: 1.92, hw: 0.94 },
    { x: -2.0, bottom: 0.26, top: 1.96, hw: 0.96 },
    { x: 0.8, bottom: 0.26, top: 1.97, hw: 0.97 },
    { x: 1.3, bottom: 0.26, top: 1.9, hw: 0.97 },
    { x: 1.75, bottom: 0.27, top: 1.52, hw: 0.95 },
    { x: 2.08, bottom: 0.3, top: 1.12, hw: 0.9 },
    { x: 2.34, bottom: 0.38, top: 0.86, hw: 0.8 },
  ];
  hull(b.body, shell, { paint: bodyPaint, e: 0.3, sides: 14 });
  twoTone(b, shell, 0.3, -2.25, 1.6, 0.74, [1.25, 1.33]);
  // A contrasting stripe band along the flank, in a fixed color.
  for (const side of [1, -1] as const)
    flankBand(b.detail, shell, 0.3, -2.2, 1.5, 0.9, 1.06, side, STRIPE, 1, { lift: 0.016 });
  driver(b, shell, 0.3, 1.45, -0.34);
  sideGlass(b, shell, 0.3, 1.0, 1.72, 1.2, 1.9);
  pane(b.detail, shell, 0.3, 1.4, 2.0, [0.95, 2.19], GLASS, [0.6, 1, 0], [3, 4], 0.012);
  pane(b.detail, shell, 0.3, -2.2, -2.05, [0.7, 2.44], GLASS, [-1, 0.2, 0], [1, 4], 0.012);
  // The sliding door's rails and its edges, the doors' gap.
  doorLines(b, [-0.35, -1.6, 0.98], 0.34, 1.78, 0.97);
  // The rear doors' split and handles.
  stick(b.detail, [-2.39, 0.5, 0], [-2.39, 1.8, 0], 0.012, TRIM, 3);
  b.pair((s) => rbox(b.detail, [-2.4, 1.0, s * 0.1], [0.02, 0.05, 0.025], TRIM, { lite: true }));
  b.pair((s) => {
    stick(b.detail, [-1.6, 1.1, s * 0.975], [-0.35, 1.1, s * 0.975], 0.012, TRIM, 3);
    stick(b.detail, [-1.5, 0.95, s * 0.975], [-1.35, 0.95, s * 0.975], 0.015, TRIM, 3);
    blob(b.body, [1.45, 1.35, s * 0.93], [0.05, 0.1, 0.045], 0xffffff);
  });
  // The roof rack: two rails, cross bars on short posts, and a thick dark ladder laid along it. The memorable bit.
  const top = 2.0;
  const bars = [-1.8, -0.35, 1.1];
  b.pair((s) => {
    stick(b.detail, [-1.8, top + 0.1, s * 0.76], [1.1, top + 0.1, s * 0.76], 0.035, RACK, 4);
    for (const x of [-1.8, 1.1])
      stick(b.detail, [x, top, s * 0.76], [x, top + 0.1, s * 0.76], 0.035, RACK, 3);
    // The ladder's rails stand proud of the bars and reach past the roof's end.
    stick(b.detail, [-2.25, top + 0.22, s * 0.26], [1.5, top + 0.22, s * 0.26], 0.055, LADDER, 4);
  });
  for (const x of bars)
    stick(b.detail, [x, top + 0.1, -0.76], [x, top + 0.1, 0.76], 0.035, RACK, 4);
  for (let i = 0; i < 8; i++) {
    const x = -2.05 + i * 0.48;
    stick(b.detail, [x, top + 0.22, -0.26], [x, top + 0.22, 0.26], 0.04, LADDER, 4);
  }
  rbox(b.detail, [2.33, 0.46, 0], [0.09, 0.12, 0.8], BUMPER, { bevel: 0.05 });
  rbox(b.detail, [-2.33, 0.46, 0], [0.08, 0.12, 0.88], BUMPER, { bevel: 0.05 });
  rbox(b.detail, [2.34, 0.7, 0], [0.04, 0.08, 0.34], TRIM, { lite: true });
  b.pair((s) => {
    blob(b.detail, [2.28, 0.85, s * 0.58], [0.08, 0.09, 0.18], HEAD);
    rbox(b.detail, [-2.34, 1.0, s * 0.8], [0.04, 0.17, 0.07], TAIL, { lite: true });
  });
  b.wheelsAt(
    [-1.5, 1.55].flatMap((x) => [-0.84, 0.84].map((z) => ({ x, y: 0.38, z, r: 0.38, w: 0.26 }))),
    { stations: shell, e: 0.3 },
  );
  return b.shape(4.8);
}

function truck(): VehicleShape {
  const b = new Build();
  const cab: Station[] = [
    { x: 2.05, bottom: 0.78, top: 2.95, hw: 1.08 },
    { x: 2.2, bottom: 0.74, top: 3.1, hw: 1.15 },
    { x: 3.3, bottom: 0.74, top: 3.12, hw: 1.16 },
    { x: 3.85, bottom: 0.74, top: 2.95, hw: 1.15 },
    { x: 4.1, bottom: 0.76, top: 2.4, hw: 1.1 },
    { x: 4.2, bottom: 0.8, top: 1.8, hw: 1.02 },
  ];
  hull(b.body, cab, { paint: bodyPaint, e: 0.3, sides: 14, cap: [0.03, 0.03] });
  twoTone(b, cab, 0.3, 2.1, 4.1, 1.2, [1.85, 1.95]);
  sideGlass(b, cab, 0.3, 2.7, 3.95, 1.75, 3.0);
  pane(b.detail, cab, 0.3, 3.7, 4.12, [0.9, 2.24], GLASS, [0.8, 1, 0], [2, 4], 0.014);
  driver(b, cab, 0.3, 3.9, -0.4);
  doorLines(b, [2.65, 3.98], 0.9, 2.5, 1.14);
  // Face: a chrome-barred grille, big lamps and a chrome bumper with a step.
  rbox(b.detail, [4.22, 1.15, 0], [0.05, 0.3, 0.74], TRIM, { lite: true });
  for (const y of [0.98, 1.15, 1.32]) {
    stick(b.detail, [4.28, y, -0.7], [4.28, y, 0.7], 0.03, CHROME, 3);
  }
  rbox(b.detail, [4.23, 0.55, 0], [0.14, 0.14, 1.06], CHROME, { bevel: 0.07 });
  b.pair((s) => {
    blob(b.detail, [4.2, 1.2, s * 0.92], [0.09, 0.12, 0.15], HEAD);
    blob(b.body, [3.55, 2.2, s * 1.2], [0.05, 0.14, 0.08], 0xffffff);
  });
  // The chassis, a fuel tank slung under it, and the flatbed's deck standing proud of the wheels.
  rbox(b.detail, [-0.9, 1.0, 0], [3.4, 0.22, 0.6], CHASSIS, { bevel: 0.1 });
  stick(b.detail, [-1.7, 0.52, 0.86], [-0.2, 0.52, 0.86], 0.24, TANK, 8);
  rbox(b.detail, [-1.0, 1.34, 0], [3.1, 0.1, 1.2], DECK, { bevel: 0.06, e: 0.5 });
  // Headboard behind the cab, stake sides, and the exhaust stacks beside them.
  rbox(b.detail, [1.9, 2.0, 0], [0.07, 0.62, 1.15], WOOD, { bevel: 0.05, e: 0.5 });
  const posts = [1.5, 0.3, -0.9, -2.1, -3.3, -4.0];
  b.pair((s) => {
    for (const x of posts)
      stick(b.detail, [x, 1.44, s * 1.17], [x, 2.05, s * 1.17], 0.035, WOOD, 3);
    stick(b.detail, [-4.0, 2.05, s * 1.17], [1.5, 2.05, s * 1.17], 0.03, WOOD, 3);
    stick(b.detail, [1.78, 1.0, s * 1.26], [1.78, 3.1, s * 1.26], 0.07, CHROME, 8);
    rbox(b.detail, [-3.5, 0.45, s * 1.0], [0.03, 0.25, 0.32], TRIM, { lite: true });
  });
  // The load: two bins of tomatoes, and hay at the back, strapped down.
  for (const x of [1.0, -0.3]) {
    rbox(b.detail, [x, 1.9, 0], [0.6, 0.45, 1.0], WOOD, { bevel: 0.08, e: 0.5 });
    blob(b.detail, [x, 2.3, 0], [0.55, 0.22, 0.94], TOMATO, 10, 3);
  }
  const bale = (x: number, y: number, z: number): void => {
    rbox(b.detail, [x, y, z], [0.55, 0.26, 0.9], HAY, { bevel: 0.1, e: 0.6 });
    for (const dx of [-0.2, 0.2]) {
      stick(b.detail, [x + dx, y + 0.24, z - 0.91], [x + dx, y + 0.24, z + 0.91], 0.014, ROPE, 3);
    }
  };
  bale(-1.7, 1.74, 0);
  bale(-2.9, 1.74, 0);
  bale(-2.3, 2.24, 0);
  for (const x of [-2.0, -2.6]) {
    stick(b.detail, [x, 2.52, -0.93], [x, 2.52, 0.93], 0.035, STRAP, 4);
    b.pair((s) => stick(b.detail, [x, 2.52, s * 0.93], [x, 1.5, s * 0.93], 0.035, STRAP, 4));
  }
  rbox(b.detail, [-4.14, 0.6, 0], [0.06, 0.12, 1.1], CHROME, { bevel: 0.04 });
  b.pair((s) => rbox(b.detail, [-4.16, 1.0, s * 0.9], [0.03, 0.07, 0.11], TAIL, { lite: true }));
  const wheels: WheelSpec[] = [
    ...[-1, 1].map((s) => ({ x: 3.1, y: 0.5, z: s * 1.02, r: 0.5, w: 0.3 })),
    ...[-1, 1].flatMap((s) =>
      [0.86, 1.18].map((z) => ({
        x: -2.9,
        y: 0.5,
        z: s * z,
        r: 0.5,
        w: 0.27,
        sides: z < 1 ? 8 : 12,
      })),
    ),
  ];
  b.wheelsAt(wheels.slice(0, 2), { stations: cab, e: 0.3 });
  b.wheelsAt(wheels.slice(2));
  // Mud guards over the twin rear wheels.
  for (const s of [-1, 1]) fender(b.detail, { x: -2.9, y: 0.5, z: s * 1.02 }, 0.6, 0.31, FENDER);
  return b.shape(8.4);
}

/** A vehicle of one kind (a pickup optionally with hay in its bed), facing +x, wheels on y = 0. */
export function vehicleShape(kind: VehicleKind, loaded = false): VehicleShape {
  switch (kind) {
    case 'sedan':
      return sedan();
    case 'pickup':
      return pickup(loaded);
    case 'van':
      return van();
    case 'truck':
      return truck();
  }
}

const cache = new Map<string, BufferGeometry>();

/**
 * The vehicle's one geometry (built once, shared by every car of its kind): the body and the detail
 * in one indexed mesh, a `tint` attribute of 1 on the body's vertices and 0 on the rest, so the
 * instance color paints only the body.
 */
export function vehicleGeometry(kind: VehicleKind, loaded = false): BufferGeometry {
  const key = `${kind}${loaded ? '+' : ''}`;
  let g = cache.get(key);
  if (!g) {
    const shape = vehicleShape(kind, loaded);
    const parts = [shape.body, shape.detail].map((lump, i) => {
      const geometry = lump.build();
      const count = geometry.getAttribute('position').count;
      // The body takes the car's color (a band of it only partly); the detail none.
      if (i === 1 || !geometry.getAttribute('tint')) {
        geometry.setAttribute('tint', new Float32BufferAttribute(new Array(count).fill(1 - i), 1));
      }
      return geometry;
    });
    g = mergeGeometries(parts, false)!;
    g.computeBoundingSphere();
    cache.set(key, g);
  }
  return g;
}
