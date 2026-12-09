import { Color } from 'three';
import { bikeHalves } from '../brokenBike';
import type { Vec3 } from '../meshBuilder';
import {
  capUp,
  gable,
  onEdge,
  panel,
  plate,
  prismOf,
  PropBuilder,
  slab,
  tint,
  tube,
} from './propKit';
import { PROP } from './propPalette';
import { CORNER_SPOTS, schoolSpots, storefrontSpots } from './townFurniture';

/*
 * The town blocks at the start and finish, near models: crisp and flat-shaded like the houses, with what a
 * real shopfront has: a stepped cornice with dentils, brick course lines, arched windows in frames with
 * sills and keystones, striped awnings with thickness and a scalloped valance, a door in a recess with a
 * transom, hanging shop signs (blank: no lettering), and in front a bench, a planter with a shrub and a
 * bicycle rack with two parked bikes (the riders' own bike, whole). Real size; the library keeps the cheap
 * models as the far ones. Fronts face +z.
 */

type Pt = readonly [number, number];

const GLASS = PROP.glass;
const TRIM = PROP.trim;

/** An arch-topped window: a frame, a darker pane, a keystone and a projecting sill, at depth `z` on a +z wall. */
function archedWindow(
  b: PropBuilder,
  cx: number,
  y0: number,
  w: number,
  h: number,
  z: number,
): void {
  const arch = (x: number, base: number, wide: number, tall: number): [number, number][] => {
    const r = wide / 2;
    const ys = base + tall - r;
    const arc = [0, 30, 60, 90, 120, 150, 180].map((deg): [number, number] => [
      x + r * Math.cos((deg * Math.PI) / 180),
      ys + r * Math.sin((deg * Math.PI) / 180),
    ]);
    return [[x - r, base], [x + r, base], ...arc];
  };
  plate(b, arch(cx, y0 - 0.1, w + 0.34, h + 0.2), z + 0.012, TRIM);
  plate(b, arch(cx, y0, w, h), z + 0.03, GLASS);
  // The glint, a mullion, a transom bar.
  panel(
    b,
    'front',
    cx - w * 0.38,
    cx - w * 0.16,
    y0 + h * 0.3,
    y0 + h * 0.62,
    z + 0.04,
    tint(GLASS, 1.7),
  );
  panel(b, 'front', cx - 0.025, cx + 0.025, y0, y0 + h - w / 2, z + 0.045, TRIM);
  panel(
    b,
    'front',
    cx - w / 2,
    cx + w / 2,
    y0 + h * 0.5 - 0.025,
    y0 + h * 0.5 + 0.025,
    z + 0.045,
    TRIM,
  );
  // Keystone and sill.
  slab(b, [cx - 0.13, y0 + h + 0.02, z], [cx + 0.13, y0 + h + 0.3, z + 0.1], TRIM, true);
  slab(b, [cx - w / 2 - 0.16, y0 - 0.14, z], [cx + w / 2 + 0.16, y0 - 0.04, z + 0.2], TRIM, true);
}

/** A stepped cornice with dentils along a wall of width `w` (x from -w/2), the wall face at depth `z`, from height `y`. */
function cornice(b: PropBuilder, w: number, y: number, z: number, depth: number): void {
  slab(b, [-w / 2 - 0.1, y, z - depth], [w / 2 + 0.1, y + 0.18, z + 0.12], TRIM, true);
  slab(
    b,
    [-w / 2 - 0.25, y + 0.18, z - depth - 0.15],
    [w / 2 + 0.25, y + 0.36, z + 0.3],
    TRIM,
    true,
  );
  slab(
    b,
    [-w / 2 - 0.4, y + 0.36, z - depth - 0.3],
    [w / 2 + 0.4, y + 0.66, z + 0.45],
    PROP.trim,
    true,
  );
  // Dentils under the first step.
  const n = Math.floor(w / 0.75);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.4 + i * 0.75;
    slab(b, [x, y - 0.14, z], [x + 0.28, y, z + 0.16], tint(TRIM, 0.9), true);
  }
}

/** Brick course lines: darker thin bands across a +z wall every `step` metres, from `y0` up to `y1`. */
function courses(
  b: PropBuilder,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  z: number,
  step = 0.9,
): void {
  for (let y = y0; y < y1; y += step)
    panel(b, 'front', u0, u1, y, y + 0.05, z + 0.012, PROP.brickDark);
}

/**
 * A striped awning stepping out `reach` from the wall at `top` height: sloped stripes with a thin underside, a
 * scalloped valance along the edge and two side wings. About 90 triangles.
 */
export function awningNear(
  b: PropBuilder,
  width: number,
  colorA: number,
  colorB: number,
  top = 3.5,
  reach = 1.4,
): void {
  const low = top - 0.55;
  const n = Math.max(4, Math.round(width / 0.55));
  const w = width / n;
  for (let i = 0; i < n; i++) {
    const x0 = -width / 2 + i * w;
    const x1 = x0 + w;
    const color = i % 2 === 0 ? colorA : colorB;
    // Top, underside (dimmer), and the valance scallop hanging from the front edge.
    b.quad([x0, top, 0.02], [x0, low, reach], [x1, low, reach], [x1, top, 0.02], color);
    b.quad(
      [x0, top - 0.04, 0.02],
      [x1, top - 0.04, 0.02],
      [x1, low - 0.04, reach],
      [x0, low - 0.04, reach],
      tint(color, 0.55),
      0.7,
    );
    b.quad(
      [x0, low - 0.22, reach + 0.01],
      [x1, low - 0.22, reach + 0.01],
      [x1, low, reach + 0.01],
      [x0, low, reach + 0.01],
      color,
      0.92,
    );
    b.tri(
      [x0, low - 0.22, reach + 0.01],
      [(x0 + x1) / 2, low - 0.36, reach + 0.01],
      [x1, low - 0.22, reach + 0.01],
      color,
      0.92,
    );
  }
  // The side wings: a triangle each end, both faces.
  for (const s of [-1, 1] as const) {
    const x = (s * width) / 2;
    b.tri([x, top, 0.02], [x, low, reach], [x, low - 0.22, reach], tint(colorA, 0.7), 0.8);
    b.tri([x, top, 0.02], [x, low - 0.22, reach], [x, low, reach], tint(colorA, 0.7), 0.8);
  }
  // The rod along the front edge.
  tube(b, [-width / 2, low, reach], [width / 2, low, reach], 0.02, PROP.steelDark);
}

/** A door in a recess: jambs and a lintel standing proud of the wall, the door and a glass transom set back. */
function recessedDoor(
  b: PropBuilder,
  cx: number,
  w: number,
  h: number,
  z: number,
  color: number,
): void {
  const d = 0.35;
  for (const s of [-1, 1] as const)
    slab(
      b,
      [cx + s * (w / 2 + 0.06) - 0.06, 0, z],
      [cx + s * (w / 2 + 0.06) + 0.06, h + 0.5, z + d],
      TRIM,
      true,
    );
  slab(b, [cx - w / 2 - 0.12, h + 0.5, z], [cx + w / 2 + 0.12, h + 0.66, z + d + 0.05], TRIM, true);
  // The recess: a dark reveal, the door set back, a transom above it, a handle.
  panel(b, 'front', cx - w / 2, cx + w / 2, 0, h + 0.5, z + 0.01, tint(PROP.door, 0.5));
  panel(b, 'front', cx - w / 2 + 0.06, cx + w / 2 - 0.06, 0, h, z + 0.05, color);
  panel(b, 'front', cx - w / 2 + 0.06, cx + w / 2 - 0.06, h + 0.06, h + 0.44, z + 0.05, GLASS);
  panel(b, 'front', cx - w / 2 + 0.2, cx + w / 2 - 0.2, 0.7, 1.7, z + 0.07, tint(color, 1.25));
  slab(
    b,
    [cx + w / 2 - 0.3, 1.0, z + 0.07],
    [cx + w / 2 - 0.2, 1.1, z + 0.14],
    PROP.galvanized,
    true,
  );
  // A step.
  slab(b, [cx - w / 2 - 0.25, 0, z], [cx + w / 2 + 0.25, 0.12, z + d + 0.45], PROP.concrete, true);
}

/** A blank hanging shop sign: a bracket from the wall and a framed board on two short chains. */
function hangingSign(b: PropBuilder, x: number, y: number, z: number, color: number): void {
  tube(b, [x, y + 0.5, z], [x, y + 0.5, z + 1.1], 0.03, PROP.steelDark);
  slab(b, [x - 0.02, y + 0.5, z + 1.1], [x + 0.02, y + 0.5, z + 1.1], PROP.steelDark, true);
  for (const dz of [0.15, 0.95])
    tube(b, [x, y + 0.5, z + dz], [x, y + 0.2, z + dz], 0.012, PROP.steelDark);
  slab(b, [x - 0.04, y - 0.2, z + 0.05], [x + 0.04, y + 0.2, z + 1.05], PROP.woodDark, true);
  slab(b, [x - 0.05, y - 0.15, z + 0.12], [x + 0.05, y + 0.15, z + 0.98], color, true);
}

/** A slatted park bench, 1.6 m long (along x), facing +z. */
function bench(b: PropBuilder, x: number, z: number): void {
  b.at([x, 0, z], 0, () => {
    for (const s of [-1, 1] as const) {
      slab(b, [s * 0.7 - 0.04, 0, -0.18], [s * 0.7 + 0.04, 0.45, -0.14], PROP.lampBlack, true);
      slab(b, [s * 0.7 - 0.04, 0, 0.14], [s * 0.7 + 0.04, 0.45, 0.18], PROP.lampBlack, true);
      slab(b, [s * 0.7 - 0.04, 0.45, -0.2], [s * 0.7 + 0.04, 0.92, -0.15], PROP.lampBlack, true);
    }
    for (const dz of [-0.15, 0, 0.15])
      slab(b, [-0.8, 0.45, dz - 0.06], [0.8, 0.5, dz + 0.06], PROP.postWood, true);
    for (const y of [0.62, 0.78])
      slab(b, [-0.8, y, -0.22], [0.8, y + 0.09, -0.18], PROP.postWood, true);
  });
}

/** A planter box with a round shrub in it, about 1.3 m tall. */
function planterShrub(b: PropBuilder, x: number, z: number): void {
  b.at([x, 0, z], 0, () => {
    slab(b, [-0.4, 0, -0.4], [0.4, 0.55, 0.4], PROP.brickDark, true);
    slab(b, [-0.45, 0.55, -0.45], [0.45, 0.62, 0.45], PROP.concrete, true);
    b.cone([0, 0.62, 0], 0.42, 0.3, 0.45, 8, PROP.leaf);
    b.cone([0, 0.95, 0], 0.33, 0.1, 0.4, 8, tint(PROP.leaf, 1.15));
  });
}

/** The riders' own bike, whole: the two halves of the broken bike joined where they break (drawn at the rider's scale). */
export function wholeBike(b: PropBuilder, x: number, z: number, yaw: number): void {
  const scratch = new PropBuilder();
  const halves = bikeHalves(scratch, true);
  const g = scratch.build();
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  // The front half is the one on the -x side (it leans into the road: forward is -x in the halves' space).
  const frontBreak = halves.front.tube.reduce((m, p) => (p[0] > m[0] ? p : m));
  const rearBreak = halves.rear.tube.reduce((m, p) => (p[0] < m[0] ? p : m));
  const gap: Vec3 = [
    rearBreak[0] - frontBreak[0],
    rearBreak[1] - frontBreak[1],
    rearBreak[2] - frontBreak[2],
  ];
  const mid = (halves.front.hand[0] + halves.rear.hand[0]) / 2;
  const colour = new Color();
  // Joining the cut tubes leaves one axle slightly high. Level the joined bike as a rigid
  // assembly, then seat its actual tire vertices; do not lower just one disconnected half.
  const dx = halves.front.wheel[0] + gap[0] - halves.rear.wheel[0];
  const dy = halves.front.wheel[1] + gap[1] - halves.rear.wheel[1];
  const angle = -Math.atan(dy / dx);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const point = (i: number, front: boolean): Vec3 => {
    const px = pos.getX(i) + (front ? gap[0] : 0);
    const py = pos.getY(i) + (front ? gap[1] : 0);
    return [px * cos - py * sin, px * sin + py * cos, pos.getZ(i) + (front ? gap[2] : 0)];
  };
  let lowest = Infinity;
  for (let i = 0; i < pos.count; i += 3) {
    const front = pos.getX(i) < mid;
    for (let k = 0; k < 3; k++) lowest = Math.min(lowest, point(i + k, front)[1]);
  }
  b.at([x, 0, z], yaw, () => {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const front = pos.getX(i) < mid;
      const p = (k: number): Vec3 => {
        const v = point(i + k, front);
        return [v[0], v[1] - lowest, v[2]];
      };
      colour.setRGB(col.getX(i), col.getY(i), col.getZ(i));
      b.tri(p(0), p(1), p(2), colour.getHex(), 1);
    }
  });
}

/** An inverted-U bike rack of three hoops with two parked bikes, along x, 2.4 m wide. */
function bikeRack(b: PropBuilder, x: number, z: number): void {
  b.at([x, 0, z], 0, () => {
    for (const hx of [-0.8, 0, 0.8]) {
      tube(b, [hx, 0, 0], [hx, 0.8, 0], 0.03, PROP.galvanized);
      tube(b, [hx - 0.35, 0.85, 0], [hx + 0.35, 0.85, 0], 0.03, PROP.galvanized);
      tube(b, [hx - 0.35, 0, 0], [hx - 0.35, 0.85, 0], 0.03, PROP.galvanized);
      tube(b, [hx + 0.35, 0, 0], [hx + 0.35, 0.85, 0], 0.03, PROP.galvanized);
    }
  });
  // Two bikes leaning at the hoops, nose out, a little apart.
  wholeBike(b, x - 0.4, z + 0.2, Math.PI / 2);
  wholeBike(b, x + 0.55, z + 0.2, Math.PI / 2);
}

const SIGNS = [0x2f5f96, 0xb53d31, 0x2f6a49, 0xd9a21b] as const;

/** A two-story brick block, 15 m wide and 10 m deep, near: cornice, courses, arched windows, two awned shops, a recessed door. */
export function brickStorefrontNear(b: PropBuilder, seed: number): void {
  const z = 5;
  slab(b, [-7.5, 0, -5], [7.5, 8.4, 5], PROP.brick, true);
  courses(b, -7.5, 7.5, 0.9, 8.3, z);
  for (const x of [-7.5, 7.5])
    for (let y = 0.9; y < 8.3; y += 0.9)
      panel(b, 'right', -5, 5, y, y + 0.05, x < 0 ? -7.512 : 7.512, PROP.brickDark);
  cornice(b, 15, 8.4, z, 0);
  capUp(
    b,
    [
      [-7.0, -4.6],
      [7.0, -4.6],
      [7.0, 4.6],
      [-7.0, 4.6],
    ],
    9.07,
    PROP.roofGray,
  );
  // A low parapet around the roof edge.
  for (const [lo, hi] of [
    [
      [-7.2, 9.07, -4.9],
      [7.2, 9.4, -4.7],
    ],
    [
      [-7.2, 9.07, 4.7],
      [7.2, 9.4, 4.9],
    ],
  ] as const)
    slab(b, [...lo], [...hi], PROP.brickDark, true);
  // A band between the stories, and corner pilasters.
  slab(b, [-7.6, 4.2, z], [7.6, 4.45, z + 0.14], TRIM, true);
  for (const x of [-7.3, 7.3])
    slab(b, [x - 0.25, 0, z], [x + 0.25, 8.4, z + 0.1], PROP.brickDark, true);
  // The upper windows, then the shopfronts.
  for (const x of [-5.25, -1.75, 1.75, 5.25]) archedWindow(b, x, 5.1, 1.4, 2.4, z);
  for (const x of [-5, 5]) {
    slab(b, [x - 2.1, 0, z], [x + 2.1, 0.55, z + 0.1], PROP.brickDark, true);
    panel(b, 'front', x - 1.9, x + 1.9, 0.6, 3.1, z + 0.03, GLASS);
    panel(b, 'front', x - 0.03, x + 0.03, 0.6, 3.1, z + 0.05, TRIM);
    panel(b, 'front', x - 1.9, x + 1.9, 1.9, 1.95, z + 0.05, TRIM);
    slab(b, [x - 2.1, 3.1, z], [x + 2.1, 3.3, z + 0.12], TRIM, true);
    b.at([x, 0, z], 0, () => awningNear(b, 4.2, PROP.awningRed, PROP.awningCream, 3.7));
  }
  recessedDoor(b, 0, 1.7, 2.6, z, PROP.door);
  hangingSign(b, -2.7, 3.2, z, SIGNS[seed % 4]!);
  hangingSign(b, 2.7, 3.2, z, SIGNS[(seed + 2) % 4]!);
  // On the pavement: a bench and a planter by one shop, the bike rack by the other.
  const spots = storefrontSpots(seed);
  bench(b, ...spots.bench);
  planterShrub(b, ...spots.planter);
  bikeRack(b, ...spots.rack);
}

const CORNER_R = 3.5;
function roundedFootprint(): Pt[] {
  const arc = [0, 22.5, 45, 67.5, 90].map((deg): Pt => {
    const a = (deg * Math.PI) / 180;
    return [7 - CORNER_R + CORNER_R * Math.cos(a), 5 - CORNER_R + CORNER_R * Math.sin(a)];
  });
  return [[-7, -5], [7, -5], ...arc, [-7, 5]];
}
function outset(pts: readonly Pt[], d: number): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, z]): Pt => {
    const len = Math.hypot(x - cx, z - cz) || 1;
    return [x + ((x - cx) / len) * d, z + ((z - cz) / len) * d];
  });
}

/** A tan two-story block with a rounded corner, near: cornice, arched windows in frames, green awnings, a recessed door. */
export function roundedCornerBlockNear(b: PropBuilder, seed: number): void {
  const foot = roundedFootprint();
  const centroid: Pt = [0, 0];
  prismOf(b, foot, 0, 8, PROP.tan, { hideBottom: true });
  // The cornice: three steps of outset footprint.
  prismOf(b, outset(foot, 0.12), 7.7, 7.9, TRIM);
  prismOf(b, outset(foot, 0.3), 7.9, 8.2, TRIM);
  prismOf(b, outset(foot, 0.5), 8.2, 8.55, TRIM);
  capUp(b, outset(foot, -0.45), 8.56, PROP.roofGray);
  // A band between the stories.
  prismOf(b, outset(foot, 0.08), 3.95, 4.15, TRIM);
  const n = foot.length;
  for (let i = 0; i < n; i++) {
    const a = foot[i]!;
    const c = foot[(i + 1) % n]!;
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if ((a[1] === -5 && c[1] === -5) || (a[0] === -7 && c[0] === -7)) continue;
    const small = len < 2;
    const count = small ? 1 : Math.floor(len / 3.5);
    const w = small ? 0.85 : 1.4;
    onEdge(b, a, c, centroid, () => {
      for (let k = 0; k < count; k++) {
        const u = (k - (count - 1) / 2) * 3.5;
        archedWindow(b, u, 4.9, w, 2.4, 0);
        if (!small) {
          panel(b, 'front', u - w / 2 - 0.2, u + w / 2 + 0.2, 0.6, 3.0, 0.03, GLASS);
          panel(b, 'front', u - 0.03, u + 0.03, 0.6, 3.0, 0.05, TRIM);
          slab(b, [u - w / 2 - 0.3, 0, 0], [u + w / 2 + 0.3, 0.55, 0.1], PROP.tanDark, true);
        }
      }
      if (!small) {
        awningNear(b, Math.min(len - 0.6, 3.6 * count), PROP.awningGreen, PROP.awningCream, 3.6);
        if (len > 8) {
          recessedDoor(b, len / 2 - 1.4, 1.5, 2.5, 0, PROP.door);
          hangingSign(b, -len / 2 + 1.2, 3.1, 0, SIGNS[seed % 4]!);
        }
      }
    });
  }
  // On the pavement at the front: a bench, a planter, the bike rack.
  bench(b, ...CORNER_SPOTS.bench);
  planterShrub(b, ...CORNER_SPOTS.planter);
  bikeRack(b, ...CORNER_SPOTS.rack);
}

/** The school, near: siding lines, framed windows with sills, a portico with posts and steps, a recessed double door, a cupola. */
export function schoolBuildingNear(b: PropBuilder, seed: number): void {
  const z = 5;
  slab(b, [-15, 0, -5], [15, 3.8, 5], PROP.barnWhite, true);
  // Clapboard lines along the long wall and a foundation band.
  for (let y = 0.35; y < 3.7; y += 0.3)
    panel(b, 'front', -15, 15, y, y + 0.025, z + 0.012, tint(PROP.barnWhite, 0.82));
  slab(b, [-15.05, 0, z - 0.02], [15.05, 0.3, z + 0.1], PROP.concreteDark, true);
  b.at([0, 0, 0], Math.PI / 2, () =>
    gable(b, [-5, 3.8, -15], [5, 3.8, 15], 5.2, PROP.roofGray, PROP.barnWhite, 0.4),
  );
  // The roof ridge cupola with a bell opening.
  slab(b, [-0.7, 8.95, -0.7], [0.7, 9.7, 0.7], PROP.trim, true);
  slab(b, [-0.9, 9.7, -0.9], [0.9, 9.85, 0.9], PROP.roofGray, true);
  panel(b, 'front', -0.35, 0.35, 9.0, 9.55, 0.72, tint(PROP.door, 0.6));
  b.cone([0, 9.85, 0], 0.9, 0, 0.8, 4, PROP.roofGray, Math.PI / 4);
  // The entry block with a pediment, posts and steps, and the double door in its recess.
  slab(b, [-3, 0, 5], [3, 4.4, 7], PROP.trim, true);
  gable(b, [-3, 4.4, 5], [3, 4.4, 7], 5.6, PROP.roofGray, PROP.trim, 0.3);
  recessedDoor(b, -0.85, 1.5, 2.4, 7, PROP.door);
  recessedDoor(b, 0.85, 1.5, 2.4, 7, PROP.door);
  for (const x of [-3.2, 3.2]) tube(b, [x, 0.2, 7.3], [x, 4.4, 7.3], 0.12, PROP.trim);
  slab(b, [-3.4, 4.3, 7.2], [3.4, 4.5, 7.4], PROP.trim, true);
  for (let k = 0; k < 3; k++)
    slab(
      b,
      [-2.6 - k * 0.3, 0, 7.1 + k * 0.3],
      [2.6 + k * 0.3, 0.12 + (2 - k) * 0, 7.4 + k * 0.3],
      PROP.concrete,
      true,
    );
  // The wings: framed windows with sills and lintels, and the long porch roofs on posts.
  for (const s of [-1, 1] as const) {
    for (let k = 0; k < 4; k++) {
      const x = s * (6.5 + k * 2.2);
      panel(b, 'front', x - 0.95, x + 0.95, 1.4, 2.9, z + 0.015, TRIM);
      panel(b, 'front', x - 0.8, x + 0.8, 1.5, 2.8, z + 0.03, GLASS);
      panel(b, 'front', x - 0.03, x + 0.03, 1.5, 2.8, z + 0.045, TRIM);
      panel(b, 'front', x - 0.8, x + 0.8, 2.12, 2.17, z + 0.045, TRIM);
      slab(b, [x - 1.05, 1.3, z], [x + 1.05, 1.42, z + 0.18], TRIM, true);
      slab(b, [x - 1.0, 2.9, z], [x + 1.0, 3.05, z + 0.1], TRIM, true);
    }
    const [x0, x1] = s < 0 ? [-14.5, -3.5] : [3.5, 14.5];
    slab(b, [x0, 3.0, 5.1], [x1, 3.15, 6.9], PROP.concreteDark, true);
    for (const x of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2])
      tube(b, [x, 0, 6.8], [x, 3.0, 6.8], 0.07, PROP.steelDark);
  }
  // The yard: a paved apron, the flagpole, a bench, a planter and the bike rack.
  slab(b, [-17, 0, 7], [17, 0.08, 14], PROP.concrete, true);
  tube(b, [-15.5, 0.08, 12], [-15.5, 8.6, 12], 0.09, PROP.galvanized);
  slab(b, [-15.4, 7.4, 11.97], [-13.6, 8.5, 12.03], PROP.signRed, true);
  const yard = schoolSpots(seed);
  bench(b, ...yard.bench);
  planterShrub(b, ...yard.planter);
  bikeRack(b, ...yard.rack);
}
