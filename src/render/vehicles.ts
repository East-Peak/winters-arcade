import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Lump } from './lump';
import {
  blob,
  bodyPaint,
  hull,
  pane,
  sidePane,
  rbox,
  stick,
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
  sedan: { length: 4.5, width: 1.8, height: 1.72 },
  pickup: { length: 4.9, width: 1.9, height: 1.8 },
  van: { length: 4.8, width: 1.95, height: 2.15 },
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
const SILVER = 0xc3c8cf;
const RACK = 0x55585f;
const KAYAK = 0xf0b32a;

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
      arches: this.wheels.map((w) => ({ x: w.x, y: w.y, z: w.z, r: w.r * 1.2 })),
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

function sedan(): VehicleShape {
  const b = new Build();
  const tub: Station[] = [
    { x: -2.18, bottom: 0.42, top: 0.84, hw: 0.64 },
    { x: -2.12, bottom: 0.3, top: 0.97, hw: 0.82 },
    { x: -1.85, bottom: 0.26, top: 1.0, hw: 0.88 },
    { x: -1.0, bottom: 0.25, top: 0.99, hw: 0.89 },
    { x: 0.3, bottom: 0.25, top: 0.97, hw: 0.89 },
    { x: 1.3, bottom: 0.26, top: 0.93, hw: 0.88 },
    { x: 1.95, bottom: 0.28, top: 0.82, hw: 0.85 },
    { x: 2.15, bottom: 0.36, top: 0.7, hw: 0.76 },
  ];
  hull(b.body, tub, { paint: bodyPaint, e: 0.3 });
  const roof: Station[] = [
    { x: -1.6, bottom: 0.9, top: 0.98, hw: 0.62 },
    { x: -1.45, bottom: 0.9, top: 1.25, hw: 0.73 },
    { x: -1.1, bottom: 0.9, top: 1.44, hw: 0.78 },
    { x: -0.6, bottom: 0.9, top: 1.48, hw: 0.78 },
    { x: 0.2, bottom: 0.9, top: 1.48, hw: 0.78 },
    { x: 0.65, bottom: 0.9, top: 1.42, hw: 0.77 },
    { x: 1.0, bottom: 0.9, top: 1.24, hw: 0.75 },
    { x: 1.28, bottom: 0.9, top: 1.02, hw: 0.69 },
  ];
  hull(b.body, roof, { paint: bodyPaint, e: 0.5 });
  const g = 0.012;
  sideGlass(b, roof, 0.5, 0.08, 0.9, 1.04, 1.5);
  sideGlass(b, roof, 0.5, -1.2, -0.18, 1.04, 1.5);
  pane(b.detail, roof, 0.5, 0.7, 1.24, [0.85, 2.29], GLASS, [0.5, 1, 0], [4, 4], g);
  pane(b.detail, roof, 0.5, -1.55, -1.2, [0.85, 2.29], GLASS, [-0.5, 1, 0], [3, 4], g);
  // The memorable bit: a mustard kayak strapped across the roof bars.
  for (const x of [-0.55, 0.15]) {
    stick(b.detail, [x, 1.49, -0.6], [x, 1.49, 0.6], 0.02, TRIM, 3);
  }
  blob(b.detail, [-0.2, 1.62, 0], [1.05, 0.12, 0.26], KAYAK, 12, 3);
  // Mirrors on the doors, body colored.
  b.pair((s) => blob(b.body, [0.95, 1.0, s * 0.86], [0.06, 0.06, 0.07], 0xffffff));
  // Bumpers, grille, lamps.
  rbox(b.detail, [2.17, 0.42, 0], [0.09, 0.12, 0.84], BUMPER, { bevel: 0.05 });
  rbox(b.detail, [-2.17, 0.42, 0], [0.09, 0.12, 0.84], BUMPER, { bevel: 0.05 });
  rbox(b.detail, [2.2, 0.6, 0], [0.04, 0.05, 0.27], TRIM, { lite: true });
  b.pair((s) => {
    blob(b.detail, [2.1, 0.76, s * 0.6], [0.08, 0.08, 0.19], HEAD);
    rbox(b.detail, [-2.19, 0.88, s * 0.62], [0.04, 0.07, 0.2], TAIL, { lite: true });
  });
  doorLines(b, [-1.12, -0.12, 0.98], 0.34, 0.94, 0.89);
  b.wheelsAt(
    [-1.4, 1.4].flatMap((x) => [-0.78, 0.78].map((z) => ({ x, y: 0.35, z, r: 0.35, w: 0.25 }))),
    { stations: tub, e: 0.3 },
  );
  return b.shape(4.5);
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
  sideGlass(b, cab, 0.5, -0.3, 0.8, 1.14, 1.8);
  pane(b.detail, cab, 0.5, 0.58, 1.12, [0.85, 2.29], GLASS, [0.5, 1, 0], [3, 4], 0.012);
  pane(b.detail, cab, 0.5, -0.56, -0.44, [0.95, 2.19], GLASS, [-1, 0.3, 0], [1, 3], 0.012);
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
      for (const dx of [-0.2, 0.2]) {
        stick(b.detail, [x + dx, y + 0.18, z - 0.37], [x + dx, y + 0.18, z + 0.37], 0.012, ROPE, 3);
      }
    };
    bale(-1.15, 1.2, 0.4);
    bale(-1.15, 1.2, -0.4);
    bale(-1.95, 1.2, 0.4);
    bale(-1.95, 1.2, -0.4);
    bale(-1.55, 1.6, 0);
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
  sideGlass(b, shell, 0.3, 1.0, 1.72, 1.2, 1.9);
  pane(b.detail, shell, 0.3, 1.4, 2.0, [0.95, 2.19], GLASS, [0.6, 1, 0], [3, 4], 0.012);
  pane(b.detail, shell, 0.3, -2.2, -2.05, [0.7, 2.44], GLASS, [-1, 0.2, 0], [1, 4], 0.012);
  // The sliding door's rails and its edges, the doors' gap.
  doorLines(b, [-0.35, -1.6, 0.98], 0.34, 1.78, 0.97);
  b.pair((s) => {
    stick(b.detail, [-1.6, 1.1, s * 0.975], [-0.35, 1.1, s * 0.975], 0.012, TRIM, 3);
    stick(b.detail, [-1.5, 0.95, s * 0.975], [-1.35, 0.95, s * 0.975], 0.015, TRIM, 3);
    blob(b.body, [1.45, 1.35, s * 0.93], [0.05, 0.1, 0.045], 0xffffff);
  });
  // The roof rack: two rails, cross bars on short posts, and a ladder laid along it. The memorable bit.
  const top = 2.0;
  const bars = [-1.8, -0.35, 1.1];
  b.pair((s) => {
    stick(b.detail, [-1.8, top + 0.1, s * 0.76], [1.1, top + 0.1, s * 0.76], 0.03, RACK, 4);
    for (const x of [-1.8, 1.1])
      stick(b.detail, [x, top, s * 0.76], [x, top + 0.1, s * 0.76], 0.03, RACK, 3);
    // The ladder's rails stand proud of the bars and reach past the roof's end.
    stick(b.detail, [-2.25, top + 0.2, s * 0.24], [1.5, top + 0.2, s * 0.24], 0.035, SILVER, 4);
  });
  for (const x of bars) stick(b.detail, [x, top + 0.1, -0.76], [x, top + 0.1, 0.76], 0.03, RACK, 4);
  for (let i = 0; i < 9; i++) {
    const x = -2.1 + i * 0.42;
    stick(b.detail, [x, top + 0.2, -0.24], [x, top + 0.2, 0.24], 0.022, SILVER, 3);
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
    { x: 2.35, bottom: 0.78, top: 2.7, hw: 1.04 },
    { x: 2.5, bottom: 0.74, top: 2.84, hw: 1.1 },
    { x: 3.3, bottom: 0.74, top: 2.86, hw: 1.12 },
    { x: 3.8, bottom: 0.74, top: 2.7, hw: 1.12 },
    { x: 4.05, bottom: 0.76, top: 2.2, hw: 1.08 },
    { x: 4.17, bottom: 0.8, top: 1.7, hw: 1.0 },
  ];
  hull(b.body, cab, { paint: bodyPaint, e: 0.3, sides: 16, cap: [0.03, 0.03] });
  sideGlass(b, cab, 0.3, 2.8, 3.85, 1.7, 2.8);
  pane(b.detail, cab, 0.3, 3.65, 4.1, [0.9, 2.24], GLASS, [0.8, 1, 0], [2, 4], 0.012);
  doorLines(b, [2.75, 3.95], 0.9, 2.2, 1.12);
  // Face: a grille and lamps, a bumper; a step.
  rbox(b.detail, [4.2, 1.05, 0], [0.04, 0.22, 0.66], TRIM, { lite: true });
  rbox(b.detail, [4.2, 0.55, 0], [0.12, 0.13, 1.02], CHROME, { bevel: 0.06 });
  b.pair((s) => {
    blob(b.detail, [4.2, 1.14, s * 0.84], [0.08, 0.11, 0.15], HEAD);
    blob(b.body, [3.65, 2.1, s * 1.18], [0.05, 0.14, 0.08], 0xffffff);
  });
  // The chassis and the flatbed's deck.
  rbox(b.detail, [-0.9, 0.82, 0], [3.4, 0.14, 0.6], CHASSIS, { bevel: 0.1 });
  rbox(b.detail, [-0.9, 1.12, 0], [3.2, 0.1, 1.2], DECK, { bevel: 0.06, e: 0.5 });
  b.pair((s) => {
    rbox(b.detail, [-1.7, 1.28, s * 1.18], [2.5, 0.06, 0.03], DECK, { lite: true });
    // Exhaust stacks behind the cab, and mud flaps behind the rear wheels.
    stick(b.detail, [2.18, 0.95, s * 1.06], [2.18, 2.95, s * 1.06], 0.07, CHROME, 8);
    rbox(b.detail, [-3.5, 0.45, s * 1.0], [0.03, 0.25, 0.32], TRIM, { lite: true });
  });
  // The load: two bins of tomatoes, and hay at the back.
  for (const x of [1.35, 0.05]) {
    rbox(b.detail, [x, 1.65, 0], [0.6, 0.45, 1.0], WOOD, { bevel: 0.08, e: 0.5 });
    blob(b.detail, [x, 2.05, 0], [0.55, 0.22, 0.94], TOMATO, 10, 3);
  }
  const bale = (x: number, y: number, z: number): void => {
    rbox(b.detail, [x, y, z], [0.55, 0.26, 0.9], HAY, { bevel: 0.1, e: 0.6 });
    for (const dx of [-0.2, 0.2]) {
      stick(b.detail, [x + dx, y + 0.24, z - 0.91], [x + dx, y + 0.24, z + 0.91], 0.014, ROPE, 3);
    }
  };
  bale(-1.7, 1.5, 0);
  bale(-2.9, 1.5, 0);
  bale(-2.3, 2.0, 0);
  rbox(b.detail, [-4.14, 0.55, 0], [0.06, 0.12, 1.1], CHROME, { bevel: 0.04 });
  b.pair((s) => rbox(b.detail, [-4.16, 0.9, s * 0.9], [0.03, 0.07, 0.11], TAIL, { lite: true }));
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
      geometry.setAttribute('tint', new Float32BufferAttribute(new Array(count).fill(1 - i), 1));
      return geometry;
    });
    g = mergeGeometries(parts, false)!;
    g.computeBoundingSphere();
    cache.set(key, g);
  }
  return g;
}
