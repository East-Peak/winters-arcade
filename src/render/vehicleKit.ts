import { Matrix4 } from 'three';
import { blobRings, Lump, type Ring, type V3 } from './lump';
import { shade } from './riderRound';

/*
 * The parts the vehicles are made of, in the motorbike's construction: smooth lofted rings, one
 * indexed mesh, vertex colors. A vehicle faces +x, with y up and its wheels on y = 0; z is across.
 */

/** One cross-section of a hull: a rounded rectangle between `bottom` and `top`, `hw` either side of `zc`. */
export interface Station {
  x: number;
  bottom: number;
  top: number;
  hw: number;
  /** The corner: 1 is an ellipse, smaller is squarer. Defaults to the hull's. */
  e?: number;
  /** Where the section is centered across the vehicle (0). */
  zc?: number;
}

export interface HullOptions {
  sides?: number;
  /** The default corner (0.42: a rounded rectangle with a generous radius). */
  e?: number;
  /** Color from the ring angle (0 along +z, a quarter turn up) and the station's x. */
  paint: (angle: number, x: number) => number;
  /** How far past the first and last station the end poles stand (a blunt cap). */
  cap?: readonly [number, number];
  place?: Matrix4;
  /** Close each end with its own flat face behind a bevel (the default); false is a bare pole. */
  flat?: boolean;
}

const superellipse =
  (e: number) =>
  (a: number): readonly [number, number] => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** e, Math.sign(s) * Math.abs(s) ** e];
  };

/** The station at `x`, interpolated between the two it falls between. */
export function stationAt(stations: readonly Station[], x: number): Station {
  const first = stations[0]!;
  if (x <= first.x) return first;
  for (let i = 1; i < stations.length; i++) {
    const b = stations[i]!;
    if (x <= b.x) {
      const a = stations[i - 1]!;
      const t = (x - a.x) / (b.x - a.x || 1);
      const mix = (p: number, q: number): number => p + (q - p) * t;
      return {
        x,
        bottom: mix(a.bottom, b.bottom),
        top: mix(a.top, b.top),
        hw: mix(a.hw, b.hw),
        zc: mix(a.zc ?? 0, b.zc ?? 0),
        ...(a.e !== undefined && b.e !== undefined ? { e: mix(a.e, b.e) } : {}),
      };
    }
  }
  return stations[stations.length - 1]!;
}

const ringOf = (st: Station, scale = 1, grow = 0): Ring => ({
  c: [st.x, (st.top + st.bottom) / 2, st.zc ?? 0],
  u: [0, 0, st.hw * scale + grow],
  v: [0, ((st.top - st.bottom) / 2) * scale + grow, 0],
  color: 0,
});

/** A point on a hull's skin at angle `a` (0 along +z, a quarter turn up), `lift` off the surface. */
export function hullPoint(st: Station, a: number, e: number, lift = 0): V3 {
  const [cx, sy] = superellipse(st.e ?? e)(a);
  const r = ringOf(st, 1, lift);
  return [r.c[0], r.c[1] + r.v[1] * sy, r.c[2] + r.u[2] * cx];
}

/** A smooth shell lofted along x through `stations`, closed by a blunt pole at each end. */
export function hull(lump: Lump, stations: readonly Station[], o: HullOptions): void {
  const e = o.e ?? 0.42;
  const sides = o.sides ?? 12;
  const [back, front] = o.cap ?? [0.04, 0.04];
  const first = stations[0]!;
  const last = stations[stations.length - 1]!;
  // A flat end face is one color (a pole is one point, and a fan of angle-colors reads as a kite).
  const ring = (st: Station, scale: number, dx = 0, flat = false): Ring => {
    const r = ringOf(st, scale);
    const face = o.paint(0, st.x);
    return {
      ...r,
      c: [r.c[0] + dx, r.c[1], r.c[2]],
      color: flat ? face : (a: number) => o.paint(a, st.x),
      shape: superellipse(st.e ?? e),
    };
  };
  // Each end: a station a little smaller, twice (the copy keeps the flat face's normal its own, so
  // the cap is one clean plane and the rounding is a bevel), then the pole.
  const end = (st: Station, dx: number): Ring[] => [ring(st, 0.9, dx), ring(st, 0.9, dx, true)];
  const flat = o.flat ?? true;
  // The first copy sits half a millimeter in: a loft reads which way is out from its first two
  // rings' progress, so they must not stand in one place.
  const b0 = flat ? [ring(first, 0.9, -back, true), ring(first, 0.9, -back + 0.0005)] : [];
  const b1 = flat ? end(last, front) : [];
  lump.loft(
    [
      ring(first, 0, -back, true),
      ...b0,
      ...stations.map((st) => ring(st, 1)),
      ...b1,
      ring(last, 0, front, true),
    ],
    sides,
    o.place,
  );
}

/** A rounded box: a hull with a bevel, centered `c`, `half` in x, y and z. */
export function rbox(
  lump: Lump,
  c: V3,
  half: V3,
  paint: number | ((angle: number) => number),
  o: { e?: number; bevel?: number; sides?: number; place?: Matrix4; lite?: boolean } = {},
): void {
  const b = Math.min(o.bevel ?? 0.03, half[0] * 0.9);
  const st = (x: number, k: number): Station => ({
    x,
    bottom: c[1] - half[1] * k,
    top: c[1] + half[1] * k,
    hw: half[2] * k,
    zc: c[2],
  });
  hull(
    lump,
    o.lite
      ? [st(c[0] - half[0], 0.9), st(c[0] + half[0], 0.9)]
      : [
          st(c[0] - half[0], 0.86),
          st(c[0] - half[0] + b, 1),
          st(c[0] + half[0] - b, 1),
          st(c[0] + half[0], 0.86),
        ],
    {
      sides: o.sides ?? 8,
      e: o.e ?? 0.4,
      paint: typeof paint === 'number' ? () => paint : paint,
      cap: [0, 0],
      flat: false,
      ...(o.place ? { place: o.place } : {}),
    },
  );
}

/** A little ellipsoid (radii in x, y, z), for lamps and knuckles. */
export function blob(lump: Lump, c: V3, radii: V3, color: number, sides = 8, lat = 3): void {
  // blobRings has its poles on y and ellipses in x/z: the radii map straight on.
  lump.loft(blobRings(c, radii, lat, color), sides);
}

/** A thin round rod, for door lines, rack rails and stacks. */
export function stick(lump: Lump, a: V3, b: V3, r: number, color: number, sides = 5): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const len = Math.hypot(...d) || 1;
  const dir = d.map((v) => v / len) as unknown as V3;
  const hint: V3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u: V3 = [
    dir[1] * hint[2] - dir[2] * hint[1],
    dir[2] * hint[0] - dir[0] * hint[2],
    dir[0] * hint[1] - dir[1] * hint[0],
  ];
  const ul = Math.hypot(...u) || 1;
  const un = u.map((v) => (v / ul) * r) as unknown as V3;
  const vn: V3 = [
    dir[1] * un[2] - dir[2] * un[1],
    dir[2] * un[0] - dir[0] * un[2],
    dir[0] * un[1] - dir[1] * un[0],
  ];
  const cap = (p: V3, pole: boolean): Ring => ({
    c: p,
    u: pole ? [0, 0, 0] : un,
    v: pole ? [0, 0, 0] : vn,
    color,
  });
  const bevel = (p: V3, s: number): V3 => [p[0] + dir[0] * s, p[1] + dir[1] * s, p[2] + dir[2] * s];
  lump.loft(
    [cap(bevel(a, -r * 0.3), true), cap(a, false), cap(b, false), cap(bevel(b, r * 0.3), true)],
    sides,
  );
}

/** Wheel colors. */
export const TIRE = 0x1b1b1f;
export const RIM = 0x7b818a;
export const HUB = 0x4a4d55;
export const RIM_FACE = 0x2f3238;
export const WELL = 0x141518;

export interface WheelSpec {
  x: number;
  /** The center's height: the radius, so the tire sits on y = 0. */
  y: number;
  /** The center's lateral place; its sign is the side the face looks out to. */
  z: number;
  r: number;
  w: number;
  /** Facets around the tire (12). */
  sides?: number;
}

/**
 * A wheel with its axle along z: a fat tire with rounded shoulders, a flat rim ring with a dished
 * face and a bright hub cap on the side that looks out, all one smooth loft. The inner side is
 * closed by a pole.
 */
export function wheel(lump: Lump, spec: WheelSpec, sides = spec.sides ?? 12): void {
  const { x, y, z, r: R, w } = spec;
  const out = Math.sign(z) || 1;
  const ring = (t: number, f: number, color: number): Ring => ({
    c: [x, y, z + out * t * w],
    u: [R * f, 0, 0],
    v: [0, R * f, 0],
    color,
  });
  lump.loft(
    [
      ring(-0.5, 0, TIRE),
      ring(-0.28, 1, TIRE),
      ring(0.28, 1, TIRE),
      ring(0.5, 0.7, TIRE),
      ring(0.42, 0.56, RIM),
      ring(0.4, 0.3, RIM_FACE),
      ring(0.46, 0.2, HUB),
      ring(0.5, 0, HUB),
    ],
    sides,
  );
}

/**
 * A dark wheel well painted on a hull's flank: an ellipse from the ground up to a little over the
 * wheel, laid on the skin (so it follows the hull's curve) a hair proud of it.
 */
export function well(
  lump: Lump,
  stations: readonly Station[],
  e: number,
  spec: WheelSpec,
  color = WELL,
  segments = 10,
): void {
  const side = Math.sign(spec.z) || 1;
  const radius = spec.r * 1.17;
  const grid: V3[][] = [];
  for (const f of [0.02, 1]) {
    const row: V3[] = [];
    for (let k = 0; k <= segments; k++) {
      const phi = (k / segments) * Math.PI * 2;
      const st = stationAt(stations, spec.x + radius * f * Math.cos(phi));
      // A circle about the wheel, cut off where the body ends: a half circle over the tire.
      const y = Math.max(st.bottom + 0.004, spec.y + radius * f * Math.sin(phi));
      const a = angleAtY(st, e, y);
      row.push(hullPoint(st, side === 1 ? a : Math.PI - a, e, 0.02));
    }
    grid.push(row);
  }
  lump.surface(grid, () => color, [0, 0, side]);
}

/** Keep pane rows on every body station: a chord across a roof bend cuts through the paint. */
function paneStations(
  stations: readonly Station[],
  from: number,
  to: number,
  steps: number,
): number[] {
  from = Math.max(from, stations[0]!.x);
  to = Math.min(to, stations[stations.length - 1]!.x);
  return [
    ...new Set([
      ...Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps),
      ...stations.filter((s) => s.x > from && s.x < to).map((s) => s.x),
    ]),
  ].sort((a, b) => a - b);
}

/**
 * A pane of glass lying on a hull: a smooth sheet over `xs` x `angles`, a hair off the skin, so
 * the hull's own paint shows round it as a frame and pillars. Lighter toward the top.
 */
export function pane(
  lump: Lump,
  stations: readonly Station[],
  e: number,
  from: number,
  to: number,
  angles: readonly [number, number],
  glass: number,
  outward: V3,
  steps: readonly [number, number] = [4, 3],
  lift = 0.012,
): void {
  const grid: V3[][] = [];
  for (const x of paneStations(stations, from, to, steps[0])) {
    const st = stationAt(stations, x);
    const row: V3[] = [];
    for (let j = 0; j <= steps[1]; j++) {
      row.push(hullPoint(st, angles[0] + ((angles[1] - angles[0]) * j) / steps[1], e, lift));
    }
    grid.push(row);
  }
  lump.surface(grid, (_row, col) => shade(glass, 0.85 + 0.3 * (col / steps[1])), outward);
}

/** The ring angle (0 along +z, a quarter turn up) at which a hull section stands at height `y`. */
export function angleAtY(st: Station, e: number, y: number): number {
  const ee = st.e ?? e;
  const s = (y - (st.top + st.bottom) / 2) / ((st.top - st.bottom) / 2);
  const k = Math.min(1, Math.max(-1, s));
  return Math.asin(Math.sign(k) * Math.abs(k) ** (1 / ee));
}

/**
 * A window on a flank, from `x0` to `x1` and between two heights (the top held `margin` below the
 * roof, so it follows the roof's curve): a smooth sheet a hair off the skin.
 */
export function sidePane(
  lump: Lump,
  stations: readonly Station[],
  e: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  side: 1 | -1,
  glass: number,
  steps: readonly [number, number] = [4, 2],
  margin = 0.07,
): void {
  const grid: V3[][] = [];
  for (const x of paneStations(stations, x0, x1, steps[0])) {
    const st = stationAt(stations, x);
    const top = Math.min(y1, st.top - margin);
    const row: V3[] = [];
    for (let j = 0; j <= steps[1]; j++) {
      const a = angleAtY(st, e, y0 + ((top - y0) * j) / steps[1]);
      row.push(hullPoint(st, side === 1 ? a : Math.PI - a, e, 0.012));
    }
    grid.push(row);
  }
  lump.surface(grid, (_r, col) => shade(glass, 0.85 + 0.3 * (col / steps[1])), [0, 0, side]);
}

/** A flat gray for the body: lighter on top, darker toward the belly, so the instance color shades. */
export const bodyPaint = (a: number): number => {
  const s = Math.sin(a);
  return shade(0xffffff, s >= 0 ? 0.9 + 0.1 * s : 0.9 + 0.42 * s);
};

/**
 * A band of paint laid on a flank between two heights (the top held `margin` under the hull's top,
 * so it follows the roof's curve). `tint` is how much of the car's color it takes: 1 all of it,
 * less is a paler, grayer cousin of it; `color` is the gray (or fixed color) it is painted in.
 */
export function flankBand(
  lump: Lump,
  stations: readonly Station[],
  e: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  side: 1 | -1,
  color: number,
  tint: number,
  o: { steps?: readonly [number, number]; margin?: number; lift?: number } = {},
): void {
  const [nx, ny] = o.steps ?? [8, 1];
  const grid: V3[][] = [];
  for (let i = 0; i <= nx; i++) {
    const st = stationAt(stations, x0 + ((x1 - x0) * i) / nx);
    const top = Math.min(y1, st.top - (o.margin ?? 0.03));
    const bottom = Math.min(Math.max(y0, st.bottom + 0.01), top - 0.02);
    const row: V3[] = [];
    for (let j = 0; j <= ny; j++) {
      const a = angleAtY(st, e, bottom + ((top - bottom) * j) / ny);
      row.push(hullPoint(st, side === 1 ? a : Math.PI - a, e, o.lift ?? 0.012));
    }
    grid.push(row);
  }
  lump.surface(grid, () => color, [0, 0, side], tint);
}

/** A strip along a hull over a range of ring angles (the roof's edge, say), on both sides at once. */
export function edgeBand(
  lump: Lump,
  stations: readonly Station[],
  e: number,
  x0: number,
  x1: number,
  angles: readonly [number, number],
  color: number,
  tint: number,
  nx = 6,
): void {
  for (const side of [1, -1] as const) {
    const grid: V3[][] = [];
    for (let i = 0; i <= nx; i++) {
      const st = stationAt(stations, x0 + ((x1 - x0) * i) / nx);
      grid.push(angles.map((a) => hullPoint(st, side === 1 ? a : Math.PI - a, e, 0.012)));
    }
    lump.surface(grid, () => color, [0, 1, side * 0.4], tint);
  }
}

/** The point on a hull's upper skin at lateral place `z`, lifted off it. */
export function topAt(stations: readonly Station[], e: number, x: number, z: number, lift = 0): V3 {
  const st = stationAt(stations, x);
  const ee = st.e ?? e;
  const q = Math.min(0.999, Math.abs(z - (st.zc ?? 0)) / st.hw);
  const cos = q ** (1 / ee);
  const sin = Math.sqrt(1 - cos * cos);
  return [x, (st.top + st.bottom) / 2 + ((st.top - st.bottom) / 2) * sin ** ee + lift, z];
}

/** A mud guard: an arch of body-wide strip standing over a wheel (or a pair), from one side to the other of its top. */
export function fender(
  lump: Lump,
  c: { x: number; y: number; z: number },
  radius: number,
  halfWidth: number,
  color: number,
): void {
  const squarish = (a: number): readonly [number, number] => [
    Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5,
    Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5,
  ];
  const ring = (t: number, pole = false): Ring => ({
    c: [c.x + radius * Math.cos(t), c.y + radius * Math.sin(t), c.z],
    u: [0, 0, pole ? 0 : halfWidth],
    v: pole ? [0, 0, 0] : [Math.cos(t) * 0.04, Math.sin(t) * 0.04, 0],
    color,
    shape: squarish,
  });
  const arc = [0.12, 0.3, 0.5, 0.7, 0.9].map((k) => ring(Math.PI * k));
  lump.loft([ring(Math.PI * 0.08, true), ...arc, ring(Math.PI * 0.92, true)], 8);
}
