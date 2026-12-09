import { Color, Vector3 } from 'three';
import { hash2 } from '../noise';
import { gable, panel, PropBuilder, ribbon, slab, tint, tube, type Wall } from './propKit';
import { PROP } from './propPalette';
import { brickStorefrontNear, roundedCornerBlockNear, schoolBuildingNear } from './townKit';

/*
 * The houses and farm buildings, near models: crisp (flat-shaded boards, panes, roofs) with the parts a
 * real one has: roof overhangs and a fascia, a ridge cap, a chimney with a cap, window frames with sills and a
 * darker pane with a glint, a door with its frame and steps, a porch with posts and a rail, and one
 * memorable touch a building (a rain barrel, a porch chair, a bicycle against the wall), chosen by seed. They
 * keep their real size. The library keeps today's cheap model of each as the far one.
 */

const GLASS = PROP.glass;

/** A wall's frame of reference: panels and slabs laid on it, from the wall out. */
function wallOf(b: PropBuilder, face: Wall, at: number) {
  const out = face === 'front' || face === 'right' ? 1 : -1;
  const flat = face === 'front' || face === 'back';
  return {
    /** A coloured panel `lift` metres off the wall. */
    panel: (u0: number, u1: number, y0: number, y1: number, lift: number, color: number): void =>
      panel(b, face, u0, u1, y0, y1, at + out * lift, color),
    /** A box standing out from the wall `depth` metres. */
    box: (
      u0: number,
      u1: number,
      y0: number,
      y1: number,
      depth: number,
      color: number,
      lift = 0,
    ): void => {
      const [a, c] = out > 0 ? [at + lift, at + lift + depth] : [at - lift - depth, at - lift];
      if (flat) slab(b, [u0, y0, a], [u1, y1, c], color, true);
      else slab(b, [a, y0, u0], [c, y1, u1], color, true);
    },
  };
}

/** A window: a frame, a darker pane with a glint facet, a mullion, a sill and a lintel. */
function window(
  b: PropBuilder,
  face: Wall,
  at: number,
  u: number,
  y0: number,
  y1: number,
  w = 1.0,
): void {
  const wall = wallOf(b, face, at);
  const [u0, u1] = [u - w / 2, u + w / 2];
  const t = 0.08;
  wall.panel(u0 - t, u1 + t, y0 - t, y1 + t, 0.015, PROP.trim);
  wall.panel(u0, u1, y0, y1, 0.03, GLASS);
  // The glint: a pale facet up one corner of the pane.
  wall.panel(
    u0 + w * 0.12,
    u0 + w * 0.34,
    y0 + (y1 - y0) * 0.55,
    y0 + (y1 - y0) * 0.88,
    0.04,
    tint(GLASS, 1.7),
  );
  wall.panel(u - 0.02, u + 0.02, y0, y1, 0.045, PROP.trim);
  wall.box(u0 - 0.14, u1 + 0.14, y0 - 0.1, y0 - 0.03, 0.16, PROP.trim);
  wall.box(u0 - 0.1, u1 + 0.1, y1 + 0.03, y1 + 0.1, 0.07, PROP.trim);
}

/** A door in its frame with a panel and a knob, and two steps. */
function doorAt(
  b: PropBuilder,
  face: Wall,
  at: number,
  u: number,
  y0: number,
  h: number,
  w = 1.0,
): void {
  const wall = wallOf(b, face, at);
  const [u0, u1] = [u - w / 2, u + w / 2];
  wall.panel(u0 - 0.1, u1 + 0.1, y0, y0 + h + 0.1, 0.015, PROP.trim);
  wall.panel(u0, u1, y0, y0 + h, 0.03, PROP.door);
  wall.panel(u0 + 0.12, u1 - 0.12, y0 + h * 0.5, y0 + h * 0.9, 0.045, tint(PROP.door, 1.18));
  wall.panel(u1 - 0.18, u1 - 0.1, y0 + h * 0.46, y0 + h * 0.52, 0.06, PROP.galvanized);
  wall.box(u0 - 0.2, u1 + 0.2, 0, y0 + 0.001 + 0.1, 0.55, PROP.concrete, 0);
  wall.box(u0 - 0.1, u1 + 0.1, 0, y0 + 0.1 + 0.001, 0.3, PROP.concreteDark, 0.55);
}

/** A gable roof with a fascia board round the eaves, a ridge cap, and the overhang. */
function roofOf(
  b: PropBuilder,
  lo: [number, number, number],
  hi: [number, number, number],
  ridge: number,
  color: number,
  gableEnd: number,
  over: number,
): void {
  gable(b, lo, hi, ridge, color, gableEnd, over);
  const [x0, z0, x1, z1] = [lo[0] - over, lo[2] - over, hi[0] + over, hi[2] + over];
  const eave = lo[1];
  // The fascia: a trim board along each eave, and a barge board up each gable slope.
  slab(b, [x0, eave - 0.18, z0], [x1, eave, z0 + 0.07], PROP.trim, true);
  slab(b, [x0, eave - 0.18, z1 - 0.07], [x1, eave, z1], PROP.trim, true);
  const xm = (x0 + x1) / 2;
  ribbon(b, [x0, eave, z0 - 0.01], [xm, ridge, z0 - 0.01], 0.16, PROP.trim);
  ribbon(b, [xm, ridge, z0 - 0.01], [x1, eave, z0 - 0.01], 0.16, PROP.trim);
  ribbon(b, [x0, eave, z1 + 0.01], [xm, ridge, z1 + 0.01], 0.16, PROP.trim);
  ribbon(b, [xm, ridge, z1 + 0.01], [x1, eave, z1 + 0.01], 0.16, PROP.trim);
  // The ridge cap.
  slab(b, [xm - 0.12, ridge - 0.02, z0], [xm + 0.12, ridge + 0.12, z1], tint(color, 0.75), true);
}

/** A chimney with a cap and a flue. */
function chimney(b: PropBuilder, x: number, z: number, y0: number, y1: number): void {
  slab(b, [x - 0.4, y0, z - 0.4], [x + 0.4, y1, z + 0.4], PROP.brick, true);
  slab(b, [x - 0.5, y1, z - 0.5], [x + 0.5, y1 + 0.14, z + 0.5], PROP.concreteDark, true);
  slab(b, [x - 0.2, y1 + 0.14, z - 0.2], [x + 0.2, y1 + 0.32, z + 0.2], PROP.steelDark, true);
}

/** A porch: a deck on posts with a rail and a flat roof, `w` wide, `d` deep from the wall at z0. */
function porch(b: PropBuilder, x0: number, x1: number, z0: number, d: number, h: number): void {
  slab(b, [x0, 0, z0], [x1, 0.3, z0 + d], PROP.postWeathered, true);
  slab(b, [x0 - 0.2, h, z0], [x1 + 0.2, h + 0.15, z0 + d + 0.25], PROP.roofGray, true);
  slab(b, [x0 - 0.2, h - 0.14, z0 + d + 0.1], [x1 + 0.2, h, z0 + d + 0.25], PROP.trim, true);
  for (const x of [x0 + 0.15, x1 - 0.15]) {
    tube(b, [x, 0.3, z0 + d - 0.15], [x, h, z0 + d - 0.15], 0.09, PROP.trim);
    slab(b, [x - 0.12, 0.3, z0 + d - 0.27], [x + 0.12, 0.42, z0 + d - 0.03], PROP.trim, true);
  }
  // The rail: a top and a bottom bar between the end posts with balusters, open at the middle for the steps.
  const mid = (x0 + x1) / 2;
  for (const [a, c] of [
    [x0 + 0.15, mid - 0.7],
    [mid + 0.7, x1 - 0.15],
  ] as const) {
    slab(b, [a, 0.95, z0 + d - 0.2], [c, 1.02, z0 + d - 0.1], PROP.trim, true);
    slab(b, [a, 0.4, z0 + d - 0.2], [c, 0.46, z0 + d - 0.1], PROP.trim, true);
    for (let x = a + 0.2; x < c; x += 0.3)
      tube(b, [x, 0.42, z0 + d - 0.15], [x, 0.97, z0 + d - 0.15], 0.018, PROP.trim);
  }
}

/** A rain barrel: a round butt with two hoops, a downpipe up to the eave. */
function rainBarrel(b: PropBuilder, x: number, z: number, height: number): void {
  b.cone([x, 0, z], 0.38, 0.4, 0.95, 8, PROP.woodDark);
  b.cone([x, 0.18, z], 0.42, 0.42, 0.06, 8, PROP.steelDark);
  b.cone([x, 0.7, z], 0.42, 0.42, 0.06, 8, PROP.steelDark);
  tube(b, [x, 0.95, z - 0.45], [x, height, z - 0.45], 0.05, PROP.galvanized);
}

/** A porch chair: a seat, a back and four legs, in weathered wood. */
function chair(b: PropBuilder, x: number, z: number, yaw: number): void {
  b.at([x, 0.3, z], yaw, () => {
    slab(b, [-0.25, 0.4, -0.25], [0.25, 0.46, 0.25], PROP.postWeathered, true);
    slab(b, [-0.25, 0.46, -0.27], [0.25, 1.0, -0.2], PROP.postWeathered, true);
    for (const [lx, lz] of [
      [-0.22, -0.22],
      [0.22, -0.22],
      [-0.22, 0.22],
      [0.22, 0.22],
    ] as const) {
      slab(b, [lx - 0.03, 0, lz - 0.03], [lx + 0.03, 0.4, lz + 0.03], PROP.woodDark, true);
    }
  });
}

/** A bicycle leaning on a wall: two thin wheels, a frame, a seat and bars, tipped against it. */
export function bicycle(b: PropBuilder, x: number, z: number, yaw: number, wallGap = 0.35): void {
  const scratch = new PropBuilder();
  {
    for (const dx of [-0.495, 0.495]) {
      // A wheel as a thin ring of eight bars.
      for (let k = 0; k < 8; k++) {
        const a0 = (k / 8) * Math.PI * 2;
        const a1 = ((k + 1) / 8) * Math.PI * 2;
        tube(
          scratch,
          [dx + Math.cos(a0) * 0.34, 0.36 + Math.sin(a0) * 0.34, 0.05],
          [dx + Math.cos(a1) * 0.34, 0.36 + Math.sin(a1) * 0.34, 0.05],
          0.018,
          PROP.wire,
        );
      }
    }
    tube(scratch, [-0.495, 0.36, 0.05], [0, 0.7, 0.05], 0.02, PROP.rust);
    tube(scratch, [0, 0.7, 0.05], [0.46, 0.74, 0.05], 0.02, PROP.rust);
    tube(scratch, [0, 0.7, 0.05], [0.495, 0.36, 0.05], 0.02, PROP.rust);
    slab(scratch, [-0.1, 0.78, 0.0], [0.1, 0.82, 0.1], PROP.door, true);
    tube(scratch, [0.46, 0.74, -0.15], [0.46, 0.74, 0.25], 0.02, PROP.steelDark);
    tube(scratch, [0, 0.7, 0.05], [0, 0.8, 0.05], 0.018, PROP.steelDark);
  }
  const g = scratch.build();
  g.rotateX(-0.28);
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.min.y, -wallGap - g.boundingBox!.min.z);
  const p = g.getAttribute('position');
  const c = g.getAttribute('color');
  const color = new Color();
  const point = (i: number) =>
    new Vector3().fromBufferAttribute(p, i).toArray() as [number, number, number];
  b.at([x, 0, z], yaw, () => {
    for (let i = 0; i < p.count; i += 3) {
      color.setRGB(c.getX(i), c.getY(i), c.getZ(i));
      b.tri(point(i), point(i + 1), point(i + 2), color.getHex(), 1);
    }
  });
  g.dispose();
}

/** The one memorable touch a house wears, by seed. */
function touch(b: PropBuilder, seed: number, front: number, x: number): void {
  const k = seed % 3;
  if (k === 0) rainBarrel(b, x, front - 0.2, 2.7);
  else if (k === 1) chair(b, x + 1, front + 1.4, Math.PI);
  else bicycle(b, x + 1.0, front + 0.35, 0);
}

/** A single-story ranch house in near detail (real size, 12 m by 8 m). */
export function ruralHouseNear(b: PropBuilder, seed: number): void {
  slab(b, [-6, 0, -4], [6, 2.8, 4], PROP.barnWhite, true);
  // A board course along the base and clapboard lines along the walls.
  slab(b, [-6.04, 0, -4.04], [6.04, 0.3, 4.04], tint(PROP.barnWhite, 0.82), true);
  for (const y of [0.95, 1.6, 2.25]) {
    panel(b, 'front', -6, 6, y, y + 0.04, 4.015, tint(PROP.barnWhite, 0.85));
    panel(b, 'back', -6, 6, y, y + 0.04, -4.015, tint(PROP.barnWhite, 0.85));
  }
  roofOf(b, [-6, 2.8, -4], [6, 2.8, 4], 4.6, PROP.roofGray, PROP.barnWhite, 0.55);
  chimney(b, -3.45, -2.25, 3.4, 5.4);
  porch(b, -1.8, 2.2, 4, 1.7, 2.5);
  doorAt(b, 'front', 4, 0.2, 0.3, 2.0);
  for (const u of [-4.2, -2.2, 3.4, 5.0]) window(b, 'front', 4, u, 1.0, 2.1, 1.1);
  for (const z of [-1.8, 1.4]) {
    window(b, 'right', 6, z, 1.0, 2.1);
    window(b, 'left', -6, z, 1.0, 2.1);
  }
  // A roof vent and a gable vent.
  b.cone([2.2, 3.9, -1], 0.22, 0.12, 0.35, 6, PROP.steelDark);
  panel(b, 'front', -0.4, 0.4, 3.35, 3.85, 4.035, tint(PROP.barnWhite, 0.55));
  touch(b, seed, 4, 3.4);
}

/** A two-story farmhouse in near detail. */
export function farmhouseNear(b: PropBuilder, seed: number): void {
  slab(b, [-3.6, 0, -4.5], [3.6, 5.2, 4.5], PROP.tan, true);
  slab(b, [-3.65, 0, -4.55], [3.65, 0.35, 4.55], tint(PROP.tan, 0.8), true);
  slab(b, [-3.66, 2.55, -4.56], [3.66, 2.7, 4.56], PROP.trim, true);
  for (const y of [1.0, 1.6, 3.2, 3.9, 4.5])
    panel(b, 'right', -4.5, 4.5, y, y + 0.04, 3.615, tint(PROP.tan, 0.85));
  roofOf(b, [-3.6, 5.2, -4.5], [3.6, 5.2, 4.5], 8.6, PROP.roofRust, PROP.tan, 0.5);
  chimney(b, 2.4, -0.65, 6.0, 9.2);
  // The porch across the front, a shed roof on four posts with a rail.
  slab(b, [-3.6, 0, 4.5], [3.6, 0.35, 7.1], PROP.postWeathered, true);
  slab(b, [-3.9, 3.0, 4.5], [3.9, 3.14, 7.4], PROP.roofRust, true);
  slab(b, [-3.9, 2.8, 7.25], [3.9, 3.0, 7.4], PROP.trim, true);
  for (const x of [-3.4, -1.13, 1.13, 3.4]) {
    tube(b, [x, 0.35, 7.0], [x, 2.9, 7.0], 0.1, PROP.trim);
    slab(b, [x - 0.13, 0.35, 6.87], [x + 0.13, 0.5, 7.13], PROP.trim, true);
  }
  for (const [a, c] of [
    [-3.3, -0.9],
    [0.9, 3.3],
  ] as const) {
    slab(b, [a, 1.05, 6.95], [c, 1.12, 7.05], PROP.trim, true);
    for (let x = a + 0.15; x < c; x += 0.3) tube(b, [x, 0.5, 7.0], [x, 1.07, 7.0], 0.02, PROP.trim);
  }
  doorAt(b, 'front', 4.5, 0, 0.35, 2.1);
  for (const u of [-2.4, 2.4]) window(b, 'front', 4.5, u, 1.0, 2.3, 0.95);
  for (const u of [-2.4, 0, 2.4]) window(b, 'front', 4.5, u, 3.9, 5.0, 0.95);
  for (const z of [-2.4, 0.2, 2.8]) {
    window(b, 'right', 3.6, z, 1.0, 2.3, 0.85);
    window(b, 'left', -3.6, z, 1.0, 2.3, 0.85);
  }
  chair(b, seed % 2 === 0 ? -2.2 : 2.2, 6.2, Math.PI);
  if (seed % 3 === 2) rainBarrel(b, 3.95, 3.2, 4.2);
}

/** A barn in near detail: board-and-batten walls, a hay door with a hood, an X-braced main door. */
export function barnNear(b: PropBuilder, colorway: 'red' | 'white', seed: number): void {
  const red = colorway === 'red';
  const wall = red ? PROP.barnRed : PROP.barnWhite;
  const roof = red ? PROP.roofGray : PROP.roofRust;
  const trim = red ? PROP.trim : PROP.barnGray;
  slab(b, [-6, 0, -9], [6, 5, 9], wall, true);
  slab(b, [-6.06, 0, -9.06], [6.06, 0.5, 9.06], tint(wall, 0.72), true);
  roofOf(b, [-6, 5, -9], [6, 5, 9], 8.4, roof, wall, 0.5);
  // Battens on every wall, a plank apart.
  const batten = tint(wall, 0.8);
  for (let i = 0; i < 24; i++) {
    const u = -5.8 + i * 0.5;
    panel(b, 'front', u, u + 0.12, 0.5, 5, 9.015, batten);
    panel(b, 'back', u, u + 0.12, 0.5, 5, -9.015, batten);
  }
  for (let i = 0; i < 36; i++) {
    const z = -8.8 + i * 0.5;
    panel(b, 'right', z, z + 0.12, 0.5, 5, 6.015, batten);
    panel(b, 'left', z, z + 0.12, 0.5, 5, -6.015, batten);
  }
  // The main door: a frame, a track above, the X brace, a handle.
  panel(b, 'front', -2.1, 2.1, 0, 4.0, 9.03, trim);
  panel(b, 'front', -1.9, 1.9, 0, 3.8, 9.045, PROP.door);
  ribbon(b, [-1.9, 0.05, 9.06], [1.9, 3.75, 9.06], 0.16, trim);
  ribbon(b, [-1.9, 3.75, 9.06], [1.9, 0.05, 9.06], 0.16, trim);
  slab(b, [-2.5, 4.05, 9.02], [2.5, 4.2, 9.2], PROP.steelDark, true);
  slab(b, [-0.12, 1.4, 9.06], [0.12, 1.9, 9.14], PROP.steelDark, true);
  // The hay door in the gable, a hood over it, and a beam with a pulley.
  panel(b, 'front', -0.7, 0.7, 5.8, 7.1, 9.37, trim);
  panel(b, 'front', -0.6, 0.6, 5.9, 7.0, 9.4, PROP.door);
  ribbon(b, [-0.6, 5.9, 9.42], [0.6, 7.0, 9.42], 0.1, trim);
  slab(b, [-0.9, 7.15, 9.3], [0.9, 7.3, 10.0], tint(roof, 0.9), true);
  slab(b, [-0.05, 7.5, 9.3], [0.05, 7.6, 10.6], PROP.woodDark, true);
  // Roof seams down each slope (the standing seams of sheet metal), and a man door with a window on the long wall.
  for (let i = 1; i < 12; i++) {
    const x = -6.5 + i * (13 / 12);
    const k = Math.abs(x) / 6.5;
    const y = 5 + (1 - Math.min(1, k)) * 3.4 + 0.05;
    for (const z of [-1, 1]) ribbon(b, [x, y, z * 9.4], [x, y, z * 0.1], 0.05, tint(roof, 0.7));
  }
  doorAt(b, 'right', 6, -3.5, 0.5, 2.0, 0.95);
  window(b, 'right', 6, 3.5, 2.3, 3.3, 0.9);
  window(b, 'left', -6, -2, 2.3, 3.3, 0.9);
  window(b, 'left', -6, 3, 2.3, 3.3, 0.9);
  // The lean-to on +x, on three posts.
  const [rx, ry] = [10.6, 2.8];
  b.quad([6, 4.15, 7], [rx, ry + 0.15, 7], [rx, ry + 0.15, -7], [6, 4.15, -7], roof);
  b.quad([6, 4.0, -7], [rx, ry, -7], [rx, ry, 7], [6, 4.0, 7], tint(roof, 0.6), 0.7);
  for (const z of [-6.5, 0, 6.5]) tube(b, [rx - 0.3, 0, z], [rx - 0.3, ry, z], 0.14, PROP.woodDark);
  // The touch: a stacked crate of bales under the lean-to, or a barrel beside the door.
  if (seed % 2 === 0) rainBarrel(b, 2.9, 9.4, 4.8);
  else bicycle(b, -3.4, 9.1, 0, 0.1);
}

/** A shed in near detail. */
export function shedNear(b: PropBuilder, seed: number): void {
  slab(b, [-2, 0, -1.5], [2, 2.4, 1.5], PROP.postWeathered, true);
  for (let i = 0; i < 8; i++)
    panel(
      b,
      'front',
      -1.9 + i * 0.5,
      -1.78 + i * 0.5,
      0,
      2.4,
      1.515,
      tint(PROP.postWeathered, 0.82),
    );
  slab(b, [-2.3, 2.4, -1.8], [2.3, 2.7, 1.8], PROP.roofRust, true);
  slab(b, [-2.3, 2.25, 1.7], [2.3, 2.4, 1.8], PROP.trim, true);
  doorAt(b, 'front', 1.5, 0, 0, 1.9, 1.2);
  for (const x of [-2, 2]) slab(b, [x - 0.08, 0, -1.58], [x + 0.08, 2.4, -1.5], PROP.trim, true);
  if (seed % 2 === 0) rainBarrel(b, 1.6, 1.3, 2.4);
}

/** A pump house in near detail. */
export function pumpHouseNear(b: PropBuilder): void {
  slab(b, [-1.7, 0, -1.95], [1.7, 0.12, 1.95], PROP.concrete, true);
  slab(b, [-1.5, 0.12, -1.8], [1.5, 2.4, 1.8], PROP.concreteDark, true);
  roofOf(b, [-1.5, 2.4, -1.8], [1.5, 2.4, 1.8], 3.3, PROP.roofGreen, PROP.concreteDark, 0.3);
  doorAt(b, 'front', 1.8, 0, 0.12, 1.9, 0.95);
  window(b, 'right', 1.5, 0, 1.0, 1.8, 0.7);
  // The tank beside it: a round tank on a stand with bands and a pipe.
  b.cone([2.1, 0, 0.5], 0.42, 0.42, 1.5, 10, PROP.galvanized);
  b.cone([2.1, 0.45, 0.5], 0.45, 0.45, 0.07, 10, PROP.steelDark);
  b.cone([2.1, 1.0, 0.5], 0.45, 0.45, 0.07, 10, PROP.steelDark);
  b.cone([2.1, 1.5, 0.5], 0.42, 0, 0.2, 10, PROP.steelGray);
  tube(b, [1.75, 0.9, 0.5], [1.5, 0.9, 0.5], 0.06, PROP.steelDark);
}

/** A tank house in near detail. */
export function tankHouseNear(b: PropBuilder): void {
  const wood = PROP.tan;
  slab(b, [-2.5, 0, -2.5], [2.5, 3.4, 2.5], wood, true);
  slab(b, [-2.56, 0, -2.56], [2.56, 0.3, 2.56], tint(wood, 0.78), true);
  b.cone([0, 3.4, 0], 3.54, 2.4, 0.8, 4, PROP.roofGray, Math.PI / 4);
  slab(b, [-1.7, 3.4, -1.7], [1.7, 8.8, 1.7], tint(wood, 1.06), true);
  for (let y = 4.0; y < 8.6; y += 0.6)
    panel(b, 'front', -1.7, 1.7, y, y + 0.04, 1.715, tint(wood, 0.85));
  b.cone([0, 8.8, 0], 2.83, 0, 2.4, 4, PROP.roofGreen, Math.PI / 4);
  slab(b, [-0.06, 11.0, -0.06], [0.06, 11.7, 0.06], PROP.steelDark, true);
  doorAt(b, 'front', 2.5, -0.5, 0, 2.2, 0.95);
  window(b, 'front', 2.5, 1.6, 1.1, 2.3, 0.7);
  window(b, 'right', 2.5, 0, 1.1, 2.3, 0.8);
  window(b, 'left', -2.5, 0, 1.1, 2.3, 0.8);
  for (const u of [-0.8, 0.8]) window(b, 'front', 1.7, u, 4.6, 6.2, 0.6);
  window(b, 'right', 1.7, 0, 4.6, 6.2, 0.6);
  window(b, 'left', -1.7, 0, 4.6, 6.2, 0.6);
  panel(b, 'front', -0.25, 0.25, 7.4, 8.2, 1.74, PROP.door);
  rainBarrel(b, 2.0, 2.9, 3.2);
}

/** A produce stand in near detail: crates of fruit on the counter, a striped awning with a scalloped lip. */
export function produceStandNear(b: PropBuilder, seed: number): void {
  slab(b, [-2, 0, -1.2], [2, 2.2, -1.1], PROP.postWood, true);
  for (let i = 0; i < 8; i++)
    panel(b, 'front', -1.95 + i * 0.5, -1.83 + i * 0.5, 0, 2.2, -1.085, tint(PROP.postWood, 0.8));
  slab(b, [-1.9, 0, 0.5], [1.9, 0.95, 0.95], PROP.postWeathered, true);
  slab(b, [-2.0, 0.95, 0.4], [2.0, 1.02, 1.05], PROP.trim, true);
  [PROP.awningRed, PROP.signGreen, PROP.signYellow].forEach((color, i) => {
    const x = -1.3 + i * 1.1;
    slab(b, [x - 0.4, 1.02, 0.5], [x + 0.4, 1.4, 0.95], color, true);
    // Fruit heaped in the crate.
    for (let k = 0; k < 5; k++)
      b.cone(
        [x - 0.25 + k * 0.12, 1.4, 0.62 + (k % 2) * 0.15],
        0.07,
        0.07,
        0.1,
        6,
        tint(color, 1.25),
      );
  });
  for (const x of [-1.9, 1.9]) {
    for (const z of [-1.0, 1.4]) tube(b, [x, 0, z], [x, z > 0 ? 2.3 : 2.6, z], 0.08, PROP.woodDark);
  }
  for (let i = 0; i < 4; i++) {
    const [x0, x1] = [-2.1 + i * 1.05, -2.1 + (i + 1) * 1.05];
    const color = i % 2 === 0 ? PROP.awningRed : PROP.awningCream;
    b.quad([x0, 2.7, -1.5], [x0, 2.3, 1.6], [x1, 2.3, 1.6], [x1, 2.7, -1.5], color);
    // The scalloped lip: a short drop, deeper in the middle of each stripe.
    const mid = (x0 + x1) / 2;
    b.quad([x0, 2.3, 1.6], [x0, 2.05, 1.6], [mid, 1.95, 1.6], [mid, 2.3, 1.6], color, 0.9);
    b.quad([mid, 2.3, 1.6], [mid, 1.95, 1.6], [x1, 2.05, 1.6], [x1, 2.3, 1.6], color, 0.9);
  }
  b.quad(
    [-2.1, 2.7, -1.5],
    [2.1, 2.7, -1.5],
    [2.1, 2.3, 1.6],
    [-2.1, 2.3, 1.6],
    PROP.woodDark,
    0.6,
  );
  // A hand-painted board standing by it: blank. A crate stack as the touch.
  if (seed % 2 === 0) slab(b, [2.2, 0, 0.6], [2.8, 0.5, 1.1], PROP.postWood, true);
  else slab(b, [2.2, 0, 0.6], [2.8, 0.3, 1.1], PROP.postWood, true);
}

/** The near builder of each building, by prop id (the seed varies the one touch). */
export const BUILDING_NEAR: Readonly<Record<string, (b: PropBuilder, seed: number) => void>> = {
  ruralHouse: ruralHouseNear,
  farmhouse: farmhouseNear,
  'barn:red': (b, seed) => barnNear(b, 'red', seed),
  'barn:white': (b, seed) => barnNear(b, 'white', seed),
  shed: shedNear,
  pumpHouse: (b) => pumpHouseNear(b),
  tankHouse: (b) => tankHouseNear(b),
  produceStand: produceStandNear,
  brickStorefront: brickStorefrontNear,
  roundedCornerBlock: roundedCornerBlockNear,
  schoolBuilding: schoolBuildingNear,
};

/** A seed from where a building stands, so the same place always draws the same touch. */
export const buildingSeed = (s: number): number => Math.floor(hash2(Math.round(s), 3, 17) * 3);
