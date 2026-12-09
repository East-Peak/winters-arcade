import type { BufferGeometry } from 'three';
import { Vector3 } from 'three';
import { withMotion } from './motionKit';
import { blobRings, Lump, tubeRings, type V3 } from '../lump';
import { shade } from '../riderRound';
import { rbox } from '../vehicleKit';
import { PROP } from './propPalette';

/*
 * The things at the start and along the crowds: the crowd barrier, the lamp post and the start gantry,
 * built like the riders' kit (smooth lofted parts, one indexed lump, vertex colors, the riders'
 * material). Round things are lofts (tube frames, posts, lanterns); built things stay crisp (the
 * banner is a flat sagging cloth with real thickness). Each has a near model and a cheap far one.
 */

const RED = PROP.signRed;
const WHITE = PROP.signWhite;
const IRON = PROP.lampBlack;
const STEEL = PROP.steelGray;
const STEEL_DARK = PROP.steelDark;
const GLOW = PROP.lampGlow;
const FLAGS = [0xc4271f, 0xf1efe6, 0x2f7fb5, 0xe0a812] as const;

function tube(lump: Lump, a: V3, b: V3, r: number, color: number, sides = 6): void {
  lump.loft(
    tubeRings(a, b, [
      { t: 0, r, color },
      { t: 1, r, color },
    ]),
    sides,
  );
}

const ball = (lump: Lump, c: V3, r: number, color: number, sides = 6): void => {
  lump.loft(blobRings(c, [r, r, r], 2, color), sides);
};

/** The barrier's size in life metres: two 2.5 m panels, 1.1 m tall. */
export const BARRIER = { panel: 2.5, panels: 2, height: 1.1 } as const;

/**
 * A steel crowd barrier, two panels long (+z from 0 to 5): round tube frame on flat feet, slim round
 * slats, and a red and white banner with thickness across each panel, both faces. Its first post
 * and last post are both supported, so isolated and chained panels read as complete frames.
 */
export function crowdBarrierLump(near = true): Lump {
  const lump = new Lump();
  const { panel, panels, height } = BARRIER;
  const length = panel * panels;
  // Complete end frames, each on a projecting foot.
  for (let i = 0; i <= panels; i++) {
    const z = i * panel;
    tube(lump, [0, 0.04, z], [0, height, z], near ? 0.028 : 0.04, STEEL, near ? 6 : 4);
    lump.loft(blobRings([0, 0.02, z], [0.3, 0.025, 0.07], 2, STEEL_DARK), near ? 6 : 4);
    if (near) ball(lump, [0, height + 0.01, z], 0.045, STEEL, 6);
  }
  // Rails along the top and low down, the top one rounding off at the far end.
  tube(lump, [0, height, 0], [0, height, length], near ? 0.034 : 0.045, STEEL, near ? 6 : 4);
  if (near) {
    tube(lump, [0, 0.3, 0], [0, 0.3, length], 0.02, STEEL, 5);
    ball(lump, [0, height, length], 0.045, STEEL, 6);
    // Slim round slats, seven to a panel.
    for (let i = 0; i < panels; i++) {
      for (let k = 1; k <= 7; k++) {
        const z = i * panel + (k * panel) / 8;
        tube(lump, [0, 0.3, z], [0, height, z], 0.012, shade(STEEL, 1.1), 4);
      }
    }
  }
  // The banner: a solid board, red with one white band, across the lower two thirds of each panel,
  // a hand thick, with its edges closed: a continuous ribbon seen from the road and from behind.
  for (let i = 0; i < panels; i++) {
    const [z0, z1] = [i * panel + 0.06, (i + 1) * panel - 0.06];
    const [y0, y1] = [0.12, 0.8];
    const t = 0.022;
    const rows = [y0, 0.4, 0.52, y1];
    for (const sx of [-1, 1]) {
      const grid = rows.map((y) => [z0, z1].map((z): V3 => [sx * t, y, z]));
      lump.patch(grid, (r) => (r === 1 ? WHITE : RED), [sx, 0, 0]);
    }
    const edge = (a: V3, b: V3, c: V3, d: V3, n: V3): void => {
      lump.patch(
        [
          [a, b],
          [c, d],
        ],
        () => RED,
        n,
      );
    };
    edge([-t, y1, z0], [-t, y1, z1], [t, y1, z0], [t, y1, z1], [0, 1, 0]);
    edge([-t, y0, z0], [-t, y0, z1], [t, y0, z0], [t, y0, z1], [0, -1, 0]);
    if (near) {
      edge([-t, y0, z0], [t, y0, z0], [-t, y1, z0], [t, y1, z0], [0, 0, -1]);
      edge([-t, y0, z1], [t, y0, z1], [-t, y1, z1], [t, y1, z1], [0, 0, 1]);
    }
  }
  return lump;
}

/** The lamp post in life metres: 4 m, a cast-iron foot, a fluted shaft, a lantern with glass and a cap. */
export function lampPostLump(near = true): Lump {
  const lump = new Lump();
  const ring = (y: number, r: number, color: number = IRON) => ({
    c: [0, y, 0] as V3,
    u: [r, 0, 0] as V3,
    v: [0, 0, r] as V3,
    color,
  });
  // The foot: a stepped round plinth, then a collar into the shaft.
  lump.loft(
    near
      ? [
          ring(0, 0),
          ring(0.012, 0.3),
          ring(0.14, 0.27),
          ring(0.18, 0.2),
          ring(0.34, 0.15),
          ring(0.4, 0.12),
          ring(0.42, 0.095),
          ring(3.2, 0.055),
          ring(3.26, 0.085),
          ring(3.3, 0.06),
        ]
      : [ring(0, 0), ring(0.02, 0.28), ring(0.4, 0.13), ring(3.3, 0.06)],
    near ? 10 : 6,
  );
  // The lantern: a lower cap, the glass between four corner posts, a hat with a finial.
  const glass = shade(GLOW, 1.05);
  lump.loft(
    near
      ? [
          ring(3.3, 0.06),
          ring(3.36, 0.16),
          ring(3.44, 0.22),
          ring(3.46, 0.2, glass),
          ring(3.98, 0.24, glass),
          ring(4.0, 0.27),
          ring(4.1, 0.28),
          ring(4.34, 0.05),
          ring(4.4, 0.0),
        ]
      : [
          ring(3.3, 0.06),
          ring(3.46, 0.22),
          ring(3.46, 0.2, glass),
          ring(4.0, 0.24, glass),
          ring(4.4, 0),
        ],
    near ? 8 : 6,
  );
  if (near) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      tube(
        lump,
        [Math.cos(a) * 0.235, 3.46, Math.sin(a) * 0.235],
        [Math.cos(a) * 0.255, 4.0, Math.sin(a) * 0.255],
        0.012,
        IRON,
        4,
      );
    }
    ball(lump, [0, 4.43, 0], 0.035, IRON, 6);
  }
  return lump;
}

/** Where a bunting string ends: a point in the gantry's frame (x across the road, z along it). */
export type Anchor = V3;

/** The gantry in metres, not scaled: legs 9 m apart, truss to 6.4 m, the banner above it. */
export const GANTRY = { half: 4.5, truss: 5.55, top: 6.4 } as const;

/**
 * The start gantry: two hollow truss uprights on broad feet, a double lattice truss on round chords, a sagging banner board
 * with thickness above it, a clock box (a round blank dial and two hands, no figures) and bunting strings
 * of pennants from the truss ends down to the lamp posts `anchors`.
 */
export function gantryLump(anchors: readonly Anchor[], near = true): Lump {
  const lump = new Lump();
  const { half, truss, top } = GANTRY;
  for (const s of [-1, 1]) {
    // Four chords make each upright a hollow truss section, matching the crossbeam.
    for (const dx of [-0.22, 0.22])
      for (const z of [-0.3, 0.3])
        tube(
          lump,
          [s * half + dx, 0.16, z],
          [s * half + dx, top, z],
          0.065,
          STEEL_DARK,
          near ? 5 : 3,
        );
    const levels = near ? 5 : 2;
    for (const z of [-0.3, 0.3])
      for (let i = 0; i < levels; i++) {
        const y0 = 0.16 + ((top - 0.16) * i) / levels;
        const y1 = 0.16 + ((top - 0.16) * (i + 1)) / levels;
        const dx = i % 2 ? 0.22 : -0.22;
        tube(lump, [s * half + dx, y0, z], [s * half - dx, y1, z], 0.035, STEEL, near ? 4 : 3);
      }
    rbox(lump, [s * half, 0.08, 0], [0.6, 0.08, 0.95], STEEL_DARK, {
      bevel: 0.03,
      sides: 6,
      lite: true,
    });
  }
  // The truss: two planes of chords with a zig-zag between them.
  const bays = near ? 8 : 4;
  for (const z of [-0.3, 0.3]) {
    tube(lump, [-half, top, z], [half, top, z], 0.1, STEEL_DARK, near ? 8 : 5);
    tube(lump, [-half, truss, z], [half, truss, z], 0.1, STEEL_DARK, near ? 8 : 5);
    for (let i = 0; i < bays; i++) {
      const x0 = -half + (i * 2 * half) / bays;
      const x1 = x0 + (2 * half) / bays;
      const up = i % 2 === 0;
      tube(lump, [x0, up ? truss : top, z], [x1, up ? top : truss, z], 0.045, STEEL, near ? 4 : 3);
      if (near && i > 0) tube(lump, [x0, truss, z], [x0, top, z], 0.04, STEEL, 4);
    }
  }
  // Cross ties between the two planes at each end and the middle.
  if (near)
    for (const x of [-half, 0, half]) tube(lump, [x, top, -0.3], [x, top, 0.3], 0.05, STEEL, 4);
  // The banner: a board with a bevelled frame, a sag in its face, red edge bands, both faces.
  const [bx, y0, y1] = [3.6, top + 0.12, top + 1.2];
  const cols = near ? 12 : 2;
  const face = (z: number, out: number): V3[][] => {
    const rows = near ? 3 : 1;
    const g: V3[][] = [];
    for (let r = 0; r <= rows; r++) {
      const row: V3[] = [];
      for (let c = 0; c <= cols; c++) {
        const t = c / cols;
        const sag = near ? -0.07 * Math.sin(Math.PI * t) : 0;
        row.push([
          -bx + 2 * bx * t,
          y0 + ((y1 - y0) * r) / rows + sag,
          z + (near ? out * 0.02 * Math.sin(Math.PI * t) : 0),
        ]);
      }
      g.push(row);
    }
    return g;
  };
  for (const [z, out] of [
    [0.1, 1],
    [-0.1, -1],
  ] as const) {
    lump.patch(face(z, out), (r) => (near && (r === 0 || r === 2) ? RED : WHITE), [0, 0, out]);
  }
  rbox(lump, [0, (y0 + y1) / 2 - 0.02, 0], [bx, (y1 - y0) / 2 - 0.01, 0.1], WHITE, {
    bevel: 0.03,
    sides: 6,
    lite: true,
  });
  tube(lump, [-bx, y0, 0], [-bx, truss, 0], 0.04, STEEL, 4);
  tube(lump, [bx, y0, 0], [bx, truss, 0], 0.04, STEEL, 4);
  if (near) {
    // The clock box on the truss's middle: a rounded box, a round blank dial each side, two hands.
    rbox(lump, [0, truss - 0.55, 0], [0.55, 0.38, 0.42], STEEL_DARK, { bevel: 0.08, sides: 8 });
    for (const z of [-1, 1]) {
      const dial = z * 0.43;
      lump.loft(
        tubeRings(
          [0, truss - 0.55, dial - z * 0.01],
          [0, truss - 0.55, dial + z * 0.01],
          [
            { t: 0, r: 0.3, color: WHITE },
            { t: 1, r: 0.3, color: WHITE },
          ],
          { start: true, end: true },
        ),
        12,
      );
      tube(
        lump,
        [0, truss - 0.55, dial + z * 0.015],
        [0.16, truss - 0.42, dial + z * 0.015],
        0.02,
        IRON,
        4,
      );
      tube(
        lump,
        [0, truss - 0.55, dial + z * 0.015],
        [-0.05, truss - 0.4, dial + z * 0.015],
        0.025,
        IRON,
        4,
      );
    }
    // Bunting: a string from each truss end to each anchor, a pennant every 0.7 m.
    for (const anchor of anchors) {
      const start: V3 = [Math.sign(anchor[0]) * half, top, 0];
      bunting(lump, start, anchor);
    }
  }
  return lump;
}

/**
 * The gantry's cloth swaying on the GPU: the banner's face breathes in and out, and the pennants swing
 * from their strings a little (more the farther they are from where the string is tied).
 */
export function gantryWithSway(g: BufferGeometry): BufferGeometry {
  const { half, top } = GANTRY;
  const bx = 3.6;
  return withMotion(
    g,
    2,
    (v) => {
      if (v.y > top + 0.1 && Math.abs(v.x) < bx + 0.05) {
        const edge = 1 - (v.x / bx) ** 2;
        return new Vector3(0, 0, 0.1 * Math.max(0, edge));
      }
      if (v.y < top - 0.02 && (Math.abs(v.x) > half + 0.05 || Math.abs(v.z) > 0.4)) {
        const dist = Math.hypot(Math.abs(v.x) - half, v.z);
        const w = Math.min(1, dist / 3);
        return new Vector3(0.1 * w, 0, 0.1 * w);
      }
      return null;
    },
    0.5,
  );
}

/** A string between two points with a sag, and pennants hanging in alternating colors. */
function bunting(lump: Lump, a: V3, b: V3): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const pieces = Math.max(4, Math.round(length / 0.9));
  const at = (t: number): V3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - 0.045 * length * Math.sin(Math.PI * t),
    a[2] + (b[2] - a[2]) * t,
  ];
  for (let i = 0; i < pieces; i++) {
    const [p, q] = [at(i / pieces), at((i + 1) / pieces)];
    tube(lump, p, q, 0.008, IRON, 3);
    if (i === 0) continue;
    // A square pennant hung from the string at its corner (a diamond), alternate colors.
    const m = at((i + 0.5) / pieces);
    const color = FLAGS[i % FLAGS.length]!;
    const w = 0.22;
    const dz = Math.abs(b[2] - a[2]) < 1e-6 ? 1 : 0;
    const side: V3 = dz ? [0, 0, w] : [w, 0, 0];
    const grid: V3[][] = [
      [
        [m[0] - side[0], m[1], m[2] - side[2]],
        [m[0] + side[0], m[1], m[2] + side[2]],
      ],
      [
        [m[0] - side[0] * 0.2, m[1] - w * 1.6, m[2] - side[2] * 0.2],
        [m[0] + side[0] * 0.2, m[1] - w * 1.6, m[2] + side[2] * 0.2],
      ],
    ];
    lump.patch(grid, () => color, [1, 0, 1]);
    lump.patch(grid, () => color, [-1, 0, -1]);
  }
}
