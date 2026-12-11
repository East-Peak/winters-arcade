import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import {
  capUp,
  gable,
  nth,
  onEdge,
  panel,
  plate,
  prismOf,
  PropBuilder,
  ribbon,
  slab,
  tube,
} from './propKit';

/** The town: brick and tan blocks, awnings, lamp posts, a school, the start gantry. Fronts face +z. No lettering. */

type Pt = readonly [number, number];

/** An arched window: a rectangle `w` wide and `h` tall from `y0`, topped with a four-piece arch. */
function archWindow(cx: number, y0: number, w: number, h: number): [number, number][] {
  const r = w / 2;
  const ys = y0 + h - r;
  const arc = [0, 45, 90, 135, 180].map((deg): [number, number] => [
    cx + r * Math.cos((deg * Math.PI) / 180),
    ys + r * Math.sin((deg * Math.PI) / 180),
  ]);
  return [[cx - r, y0], [cx + r, y0], ...arc];
}

/** A plain striped awning, `width` wide, stepping out 1.3 m from a wall (local +z) at 3.5 m up. Eighteen triangles. */
export function awning(b: PropBuilder, width: number, colorA: number, colorB: number): void {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const x0 = -width / 2 + (i * width) / n;
    const x1 = x0 + width / n;
    const color = i % 2 === 0 ? colorA : colorB;
    b.quad([x0, 3.5, 0.02], [x0, 3.0, 1.3], [x1, 3.0, 1.3], [x1, 3.5, 0.02], color);
    b.quad([x0, 2.7, 1.3], [x1, 2.7, 1.3], [x1, 3.0, 1.3], [x0, 3.0, 1.3], color, 0.9);
  }
  b.quad(
    [-width / 2, 3.5, 0.02],
    [width / 2, 3.5, 0.02],
    [width / 2, 3.0, 1.3],
    [-width / 2, 3.0, 1.3],
    PROP.woodDark,
    0.6,
  );
}

/** A two-story brick block, 15 m wide: arched upper windows, shop windows under striped awnings, a cornice. */
export function brickStorefront(b: PropBuilder): void {
  slab(b, [-7.5, 0, -5], [7.5, 8.4, 5], PROP.brick, true);
  slab(b, [-7.6, 8.4, -5.1], [7.6, 9.0, 5.1], PROP.trim, true);
  capUp(
    b,
    [
      [-7.2, -4.7],
      [7.2, -4.7],
      [7.2, 4.7],
      [-7.2, 4.7],
    ],
    9.01,
    PROP.roofGray,
  );
  panel(b, 'front', -7.5, 7.5, 4.25, 4.45, 5.02, PROP.trim);
  for (const x of [-7.3, 0, 7.3]) panel(b, 'front', x - 0.2, x + 0.2, 0, 8.4, 5.02, PROP.brickDark);
  for (const x of [-5.25, -1.75, 1.75, 5.25]) {
    plate(b, archWindow(x, 5.2, 1.4, 2.2), 5.03, PROP.glass);
  }
  for (const x of [-5, 5]) {
    panel(b, 'front', x - 1.8, x + 1.8, 0.7, 3.0, 5.03, PROP.glass);
    b.at([x, 0, 5], 0, () => awning(b, 4, PROP.awningRed, PROP.awningCream));
  }
  panel(b, 'front', -1, 1, 0, 2.6, 5.03, PROP.door);
}

const CORNER_R = 3.5;
/** The footprint of the rounded-corner block: 14 m by 10 m with the front-right corner rounded. */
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

/** A tan two-story block with a rounded corner, arched windows round it, awnings over the shops. */
export function roundedCornerBlock(b: PropBuilder): void {
  const foot = roundedFootprint();
  const centroid: Pt = [0, 0];
  prismOf(b, foot, 0, 8, PROP.tan, { hideBottom: true });
  prismOf(b, outset(foot, 0.25), 8, 8.5, PROP.trim);
  capUp(b, outset(foot, -0.45), 8.51, PROP.roofGray);
  const n = foot.length;
  for (let i = 0; i < n; i++) {
    const a = nth(foot, i);
    const c = nth(foot, (i + 1) % n);
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    // the back and left walls stay plain
    if ((a[1] === -5 && c[1] === -5) || (a[0] === -7 && c[0] === -7)) continue;
    const small = len < 2;
    const count = small ? 1 : Math.floor(len / 3.5);
    const w = small ? 0.85 : 1.4;
    onEdge(b, a, c, centroid, () => {
      for (let k = 0; k < count; k++) {
        const u = (k - (count - 1) / 2) * 3.5;
        plate(b, archWindow(u, 4.9, w, 2.2), 0.02, PROP.glass);
        panel(b, 'front', u - w / 2, u + w / 2, 0.7, 2.9, 0.02, PROP.glass);
      }
      if (!small) {
        awning(b, Math.min(len - 0.4, 4 * count), PROP.awningGreen, PROP.awningCream);
      }
    });
  }
}

/** A black cast-iron lamp post, about 4.25 m, with a warm glass lantern. */
export function lampPost(b: PropBuilder): void {
  b.cone([0, 0, 0], 0.25, 0.14, 0.5, 6, PROP.lampBlack);
  b.cone([0, 0.5, 0], 0.1, 0.06, 3.05, 6, PROP.lampBlack);
  b.cone([0, 3.55, 0], 0.2, 0.28, 0.45, 4, PROP.lampGlow, Math.PI / 4);
  b.cone([0, 4.0, 0], 0.34, 0, 0.25, 4, PROP.lampBlack, Math.PI / 4);
}

/** A clay planter box with a round green shrub: 0.9 m square, 1.55 m tall. */
export function planter(b: PropBuilder): void {
  b.box([0, 0.35, 0], [0.9, 0.7, 0.9], PROP.planterClay, 0, 0.85);
  b.cone([0, 0.7, 0], 0.45, 0.28, 0.5, 6, PROP.leaf);
  b.cone([0, 1.2, 0], 0.28, 0, 0.35, 6, PROP.leaf, 0.5);
}

/**
 * A generic single-story school: 30 m long, pale walls under a gray roof, a long row of windows, a
 * gabled entrance and a covered walk on posts, a flagpole and a small paved yard in front (+z).
 * Nothing written on it.
 */
export function schoolBuilding(b: PropBuilder): void {
  slab(b, [-15, 0, -5], [15, 3.8, 5], PROP.barnWhite, true);
  b.at([0, 0, 0], Math.PI / 2, () =>
    gable(b, [-5, 3.8, -15], [5, 3.8, 15], 5.2, PROP.roofGray, PROP.barnWhite, 0.4),
  );
  slab(b, [-3, 0, 5], [3, 4.4, 7], PROP.trim, true);
  gable(b, [-3, 4.4, 5], [3, 4.4, 7], 5.6, PROP.roofGray, PROP.trim, 0.3);
  for (const x of [-1.4, 1.4]) panel(b, 'front', x - 0.5, x + 0.5, 0, 2.4, 7.02, PROP.door);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const x = s * (6.5 + k * 2.2);
      panel(b, 'front', x - 0.8, x + 0.8, 1.5, 2.8, 5.02, PROP.glass);
    }
    const [x0, x1] = s < 0 ? [-14.5, -3.5] : [3.5, 14.5];
    slab(b, [x0, 3.0, 5.1], [x1, 3.15, 6.9], PROP.concreteDark);
    for (const x of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2])
      tube(b, [x, 0, 6.8], [x, 3.0, 6.8], 0.07, PROP.steelDark);
  }
  // The yard: a paved apron from the walk to a low curb, and the flagpole at one corner.
  slab(b, [-17, 0, 7], [17, 0.08, 14], PROP.concrete, true);
  tube(b, [-15.5, 0.08, 12], [-15.5, 8.6, 12], 0.09, PROP.galvanized);
  slab(b, [-15.4, 7.4, 11.97], [-13.6, 8.5, 12.03], PROP.signRed, true);
}

/** A truss arch over a 7 m road: two piers, a lattice truss at 5.5 m, and a blank board above. */
export function startGantry(b: PropBuilder): void {
  for (const s of [-1, 1])
    slab(b, [s * 4.5 - 0.25, 0, -0.3], [s * 4.5 + 0.25, 6.4, 0.3], PROP.steelGray, true);
  tube(b, [-4.5, 6.2, 0], [4.5, 6.2, 0], 0.12, PROP.steelDark);
  tube(b, [-4.5, 5.55, 0], [4.5, 5.55, 0], 0.12, PROP.steelDark);
  const bays = 8;
  for (let i = 0; i < bays; i++) {
    const x0 = -4.5 + (i * 9) / bays;
    const x1 = x0 + 9 / bays;
    const up = i % 2 === 0;
    ribbon(b, [x0, up ? 5.55 : 6.2, 0], [x1, up ? 6.2 : 5.55, 0], 0.1, PROP.steelDark);
    if (i > 0) ribbon(b, [x0, 5.55, 0], [x0, 6.2, 0], 0.1, PROP.steelDark);
  }
  slab(b, [-3.6, 6.3, -0.1], [3.6, 7.5, 0.1], PROP.signWhite, true);
  for (const [z, flip] of [
    [0.11, 1],
    [-0.11, -1],
  ] as const) {
    const edge = (x0: number, x1: number, y0: number, y1: number): void => {
      const [a, c] = flip > 0 ? [x0, x1] : [x1, x0];
      b.quad([a, y0, z], [c, y0, z], [c, y1, z], [a, y1, z], PROP.signRed);
    };
    edge(-3.5, 3.5, 6.4, 6.55);
    edge(-3.5, 3.5, 7.25, 7.4);
  }
}

const family = 'town';
export const townProps: PropSpec[] = [
  {
    id: 'officeParking',
    family,
    budget: 120,
    size: [30, 0.05, 8],
    build: (b) => {
      slab(b, [-15, 0, -4], [15, 0.04, 4], 0x737779, true);
      for (let x = -12; x <= 12; x += 3)
        slab(b, [x, 0.04, -3.5], [x + 0.08, 0.05, 1.5], PROP.signWhite, true);
    },
  },
  {
    id: 'dedicationPlinth',
    family,
    budget: 24,
    size: [4, 1, 1.2],
    build: (b) => {
      slab(b, [-2, 0, -0.6], [2, 0.2, 0.6], PROP.stoneDark, true);
      slab(b, [-1.9, 0.2, -0.5], [1.9, 1, 0.5], PROP.stone, true);
    },
  },
  // The existing low, wide building kit, kept at its economical detail for office campuses.
  { id: 'officeBlock', family, budget: 170, size: [34, 8.6, 19.4], build: schoolBuilding },
  { id: 'brickStorefront', family, budget: 130, size: [15.2, 9.0, 11.4], build: brickStorefront },
  {
    id: 'roundedCornerBlock',
    family,
    budget: 200,
    size: [15.5, 8.5, 11.5],
    build: roundedCornerBlock,
  },
  { id: 'lampPost', family, budget: 60, size: [0.5, 4.25, 0.5], build: lampPost },
  { id: 'planter', family, budget: 40, size: [0.9, 1.55, 0.9], build: planter },
  { id: 'schoolBuilding', family, budget: 170, size: [34, 8.6, 19.4], build: schoolBuilding },
  { id: 'startGantry', family, budget: 115, size: [9.5, 7.5, 0.6], build: startGantry },
];
