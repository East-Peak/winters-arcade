import type { Vec3 } from '../meshBuilder';
import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { beam, extrudeZ, PropBuilder, ribbon, slab, solid, tube } from './propKit';

/** Bridges, an embankment with an overpass, a canal. Long axes run along z unless noted; no lettering. */

const SPAN = 40;
const PANELS = 8;
const DECK_Y = 8.0;
const CHORD_LOW = 8.45;
const CHORD_HIGH = 14.5;
const TRUSS_X = 2.6;

/** A stone pier under a bridge seat, 6.4 m by 3.8 m at the foot, `height` tall. */
function pier(b: PropBuilder, z: number, height: number): void {
  const [w0, d0, w1, d1] = [3.2, 1.9, 2.6, 1.5];
  const verts: Vec3[] = [
    [-w0, 0, z - d0],
    [w0, 0, z - d0],
    [w0, 0, z + d0],
    [-w0, 0, z + d0],
    [-w1, height, z - d1],
    [w1, height, z - d1],
    [w1, height, z + d1],
    [-w1, height, z + d1],
  ];
  solid(
    b,
    verts,
    [
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
      [4, 5, 6, 7],
    ],
    PROP.stone,
    {
      hideBottom: true,
    },
  );
  slab(
    b,
    [-w1 - 0.3, height, z - d1 - 0.2],
    [w1 + 0.3, height + 0.3, z + d1 + 0.2],
    PROP.stoneDark,
    false,
  );
}

/** One 40 m Pratt truss from `z0` to `z0 + 40`: two chords, posts and counter-sloped diagonals on each side. */
function trussSpan(b: PropBuilder, z0: number): void {
  const p = SPAN / PANELS;
  const z = (i: number): number => z0 + i * p;
  for (const s of [-1, 1]) {
    const x = s * TRUSS_X;
    beam(b, [x, CHORD_LOW, z(0)], [x, CHORD_LOW, z(PANELS)], 0.5, 0.55, PROP.steelDark);
    beam(b, [x, CHORD_HIGH, z(0)], [x, CHORD_HIGH, z(PANELS)], 0.5, 0.55, PROP.steelGray);
    const web = (za: number, ya: number, zb: number, yb: number, color: number): void =>
      ribbon(b, [x, ya, za], [x, yb, zb], 0.3, color);
    // inclined end posts, then verticals, then diagonals that fall toward the middle
    web(z(0), CHORD_LOW, z(1), CHORD_HIGH, PROP.steelGray);
    web(z(PANELS), CHORD_LOW, z(PANELS - 1), CHORD_HIGH, PROP.steelGray);
    for (let i = 1; i < PANELS; i++) web(z(i), CHORD_LOW, z(i), CHORD_HIGH, PROP.steelGray);
    for (let i = 1; i < PANELS / 2; i++) web(z(i), CHORD_HIGH, z(i + 1), CHORD_LOW, PROP.steelDark);
    for (let i = PANELS / 2; i < PANELS - 1; i++) {
      web(z(i + 1), CHORD_HIGH, z(i), CHORD_LOW, PROP.steelDark);
    }
  }
  // the deck between the trusses, and a lateral strut across the top at each end
  slab(b, [-2.9, DECK_Y - 0.35, z(0)], [2.9, CHORD_LOW - 0.1, z(PANELS)], PROP.steelDark);
  for (let i = 0; i <= PANELS; i += 2) {
    if (i > 0 && i < PANELS)
      beam(
        b,
        [-TRUSS_X, DECK_Y - 0.25, z(i)],
        [TRUSS_X, DECK_Y - 0.25, z(i)],
        0.25,
        0.45,
        PROP.steelDark,
      );
    beam(
      b,
      [-TRUSS_X, CHORD_HIGH, z(i)],
      [TRUSS_X, CHORD_HIGH, z(i)],
      0.22,
      0.25,
      PROP.steelDark,
      true,
    );
    if (i < PANELS) {
      ribbon(
        b,
        [-TRUSS_X, CHORD_HIGH, z(i)],
        [TRUSS_X, CHORD_HIGH, z(i + 2)],
        0.16,
        PROP.steelGray,
      );
      ribbon(
        b,
        [TRUSS_X, CHORD_HIGH, z(i)],
        [-TRUSS_X, CHORD_HIGH, z(i + 2)],
        0.16,
        PROP.steelGray,
      );
    }
  }
}

/**
 * A steel Pratt truss railroad bridge on stone piers, `spans` spans of 40 m (1 to 3) with the piers
 * shared between them, centered on the origin and running along z. Decorative: it carries no road.
 */
export function trussBridge(b: PropBuilder, spans: 1 | 2 | 3): void {
  const start = (-spans * SPAN) / 2;
  for (let k = 0; k <= spans; k++) pier(b, start + k * SPAN, DECK_Y);
  for (let k = 0; k < spans; k++) trussSpan(b, start + k * SPAN);
}

/**
 * Parapets for a separately supplied concrete road deck: 7 m road, 12 m long, curbs and a
 * capped post at each corner. The road itself runs between x = -3.5 and 3.5 and is left clear.
 */
export function concreteBridge(b: PropBuilder): void {
  for (const s of [-1, 1] as const) {
    const [a, c] = s > 0 ? [3.5, 4.0] : [-4.0, -3.5];
    slab(b, [a, 0, -6], [c, 0.25, 6], PROP.concreteDark, true);
    const [wa, wc] = s > 0 ? [3.65, 3.95] : [-3.95, -3.65];
    slab(b, [wa, 0.25, -6], [wc, 0.95, 6], PROP.concrete, true);
    const [ca, cc] = s > 0 ? [3.55, 4.05] : [-4.05, -3.55];
    slab(b, [ca, 0.95, -6], [cc, 1.1, 6], PROP.concrete, true);
    for (let i = 0; i < 4; i++) {
      const zc = -4.5 + i * 3;
      b.quad(
        s > 0 ? [3.64, 0.4, zc + 0.9] : [-3.64, 0.4, zc - 0.9],
        s > 0 ? [3.64, 0.4, zc - 0.9] : [-3.64, 0.4, zc + 0.9],
        s > 0 ? [3.64, 0.85, zc - 0.9] : [-3.64, 0.85, zc + 0.9],
        s > 0 ? [3.64, 0.85, zc + 0.9] : [-3.64, 0.85, zc - 0.9],
        PROP.concreteDark,
      );
    }
    for (const e of [-1, 1] as const) {
      const [pa, pc] = s > 0 ? [3.55, 4.1] : [-4.1, -3.55];
      const [za, zc] = e > 0 ? [5.65, 6.2] : [-6.2, -5.65];
      slab(b, [pa, 0, za], [pc, 1.4, zc], PROP.concrete, true);
      slab(
        b,
        [s > 0 ? 3.5 : -4.15, 1.4, za - 0.05],
        [s > 0 ? 4.15 : -3.5, 1.55, zc + 0.05],
        PROP.stoneDark,
        true,
      );
    }
  }
}

/**
 * The one-lane bridge: parapets 1.25 m high either side of the 7 m road and a heavy concrete post,
 * a metre square and 1.9 m tall, at each corner, standing in toward the road so the way narrows.
 */
export function narrowBridge(b: PropBuilder): void {
  for (const s of [-1, 1] as const) {
    const [a, c] = s > 0 ? [3.5, 4.1] : [-4.1, -3.5];
    slab(b, [a, 0, -6], [c, 0.25, 6], PROP.concreteDark, true);
    slab(b, [a, 0.25, -6], [c, 1.25, 6], PROP.concrete, true);
    slab(
      b,
      [a - (s > 0 ? 0.1 : -0.1), 1.25, -6],
      [c + (s > 0 ? 0.1 : -0.1), 1.4, 6],
      PROP.concrete,
      true,
    );
    for (const e of [-1, 1] as const) {
      const [pa, pc] = s > 0 ? [3.0, 4.2] : [-4.2, -3.0];
      const [za, zc] = e > 0 ? [5.0, 6.2] : [-6.2, -5.0];
      slab(b, [pa, 0, za], [pc, 1.9, zc], PROP.concrete, true);
      slab(b, [pa - 0.1, 1.9, za - 0.1], [pc + 0.1, 2.05, zc + 0.1], PROP.stoneDark, true);
    }
  }
}

/**
 * A diversion dam: a low concrete weir 22 m across with a pool of water behind it (z > 0, toward
 * the road) and the shallow water below, and a small gate structure in the middle: two piers, a
 * steel gate between them and a walkway on top.
 */
export function diversionDam(b: PropBuilder): void {
  slab(b, [-11, 0, -0.6], [11, 1.4, 0.6], PROP.concrete, true);
  slab(b, [-11, 0, -3], [11, 0.25, -0.6], PROP.concreteDark, true);
  for (const x of [-3, 3]) slab(b, [x - 0.4, 0, -1.4], [x + 0.4, 3.4, 1.4], PROP.concrete, true);
  slab(b, [-3.4, 3.4, -1.5], [3.4, 3.65, 1.5], PROP.concreteDark, true);
  slab(b, [-2.6, 1.4, -0.3], [2.6, 3.0, 0.3], PROP.steelDark, true);
  slab(b, [3.6, 0, -1.2], [6, 2.4, 1.2], PROP.concrete, true);
  slab(b, [3.5, 2.4, -1.3], [6.1, 2.55, 1.3], PROP.roofGray, true);
  // The pool behind the weir, a hand under its crest, and the shallow water below.
  const water = (z0: number, z1: number, y: number): void => {
    b.quad([-10.8, y, z0], [-10.8, y, z1], [10.8, y, z1], [10.8, y, z0], PROP.water);
  };
  water(0.6, 14, 1.25);
  water(-9, -3, 0.3);
}

/** The dry pasture's own gold: the eased end of the embankment is the ground's color, lit like it, not a dark face. */
const GROUND_GOLD = 0xcfa857;

/** The overpass's opening: 16.4 m between the abutment walls (a 7 m road, shoulders, and room to spare). */
const OPENING_HALF = 8.2;
const ABUTMENT = 0.6;
/** Each embankment's length beyond its abutment wall. */
const EMBANKMENT = 14;
/** Half the overpass's length along the interstate, metres. */
export const OVERPASS_HALF_LENGTH = OPENING_HALF + ABUTMENT + EMBANKMENT;

/**
 * A section of raised interstate: 45.6 m long (x), 75.6 with its eased ends, 7 m high, 24 m across the top, with a 16.4 m
 * opening at the middle where a road passes underneath between near-vertical pale concrete
 * abutment walls. The deck rides on five girders 1.2 m deep, 5.5 m above the road.
 */
export function highwayOverpass(b: PropBuilder): void {
  const section: [number, number][] = [
    [-24.6, 0],
    [24.6, 0],
    [12, 7],
    [-12, 7],
  ];
  const wallOuter = OPENING_HALF + ABUTMENT;
  const end = OVERPASS_HALF_LENGTH;
  b.at([0, 0, 0], Math.PI / 2, () => {
    for (const side of [-1, 1]) {
      const [near, far] = [side * wallOuter, side * end].sort((p, q) => p - q) as [number, number];
      extrudeZ(b, section, near, far, PROP.bank, {
        hideBottom: true,
        colorOf: (n) =>
          Math.abs(n[2]) > 0.9
            ? n[2] * side < 0
              ? PROP.concrete // the end against the abutment, out of sight
              : PROP.bank // the far end, under the eased wedge
            : n[1] > 0.9
              ? PROP.asphalt
              : PROP.bank,
      });
      // The embankment's end eases to the ground over 15 m, in the bank's own color: no flat dark face.
      // It starts a metre under the deck's level (the highway's own surface carries on from there).
      const ramp = 15;
      const wedge: Vec3[] = [
        [-24.6, 0, side * end],
        [24.6, 0, side * end],
        [13.8, 6, side * end],
        [-13.8, 6, side * end],
        [-24.6, 0, side * (end + ramp)],
        [24.6, 0, side * (end + ramp)],
        [22, 0.05, side * (end + ramp)],
        [-22, 0.05, side * (end + ramp)],
      ];
      solid(
        b,
        wedge,
        [
          [3, 2, 6, 7],
          [1, 2, 6, 5],
          [0, 3, 7, 4],
          [4, 5, 6, 7],
        ],
        GROUND_GOLD,
        { hideBottom: true, shade: 0.95 },
      );
      // The abutment: the same section in pale concrete, its face to the opening upright.
      const [w0, w1] = [side * OPENING_HALF, side * wallOuter].sort((p, q) => p - q) as [
        number,
        number,
      ];
      extrudeZ(b, section, w0, w1, PROP.concrete, {
        hideBottom: true,
        colorOf: (n) => (n[1] > 0.9 ? PROP.asphalt : PROP.concrete),
      });
    }
  });
  // The deck: a slab on five girders, resting on the abutments.
  slab(b, [-wallOuter, 6.75, -12], [wallOuter, 6.95, 12], PROP.concrete);
  b.quad(
    [-wallOuter, 6.96, -12],
    [-wallOuter, 6.96, 12],
    [wallOuter, 6.96, 12],
    [wallOuter, 6.96, -12],
    PROP.asphalt,
  );
  for (const z of [-9, -4.5, 0, 4.5, 9]) {
    beam(b, [-8.6, 6.15, z], [8.6, 6.15, z], 0.5, 1.2, PROP.concreteDark, false);
  }
  // Concrete barriers along the deck's two edges.
  for (const z of [-1, 1]) {
    slab(
      b,
      [-wallOuter, 7.0, z > 0 ? 11.65 : -12.2],
      [wallOuter, 7.9, z > 0 ? 12.2 : -11.65],
      PROP.concrete,
      true,
    );
  }
  for (const z of [-11.5, 11.5]) {
    beam(b, [-end, 7.4, z], [end, 7.4, z], 0.1, 0.5, PROP.galvanized, true);
  }
  slab(b, [-end, 7.0, -0.3], [end, 7.8, 0.3], PROP.concrete, true);
  // lane markings: a yellow line each side of the median, white dashes between lanes, white edges
  const line = (x0: number, x1: number, z0: number, z1: number, color: number): void => {
    b.quad([x0, 7.01, z0], [x0, 7.01, z1], [x1, 7.01, z1], [x1, 7.01, z0], color);
  };
  for (const s of [-1, 1]) {
    line(-end, end, s * 0.4 - 0.075, s * 0.4 + 0.075, PROP.signYellow);
    line(-end, end, s * 10.8 - 0.1, s * 10.8 + 0.1, PROP.signWhite);
    for (let x = -18; x + 3 <= end; x += 9)
      line(x, x + 3, s * 5.6 - 0.075, s * 5.6 + 0.075, PROP.signWhite);
  }
}

/**
 * A concrete-lined trapezoid canal `length` m long: lined banks with water between, a pipe railing
 * on one side, and a check gate across the middle on two piers with a walkway and hand wheels.
 */
export function canalSegment(b: PropBuilder, length: number): void {
  for (const s of [-1, 1] as const) {
    const section: [number, number][] = [
      [s * 2.0, 0],
      [s * 3.6, 1.6],
      [s * 4.6, 1.6],
      [s * 7.0, 0],
    ];
    extrudeZ(b, section, 0, length, PROP.concrete, {
      hideBottom: true,
      colorOf: (n) => (Math.abs(n[2]) > 0.9 || n[0] * s > 0.1 ? PROP.bank : PROP.concrete),
    });
  }
  b.quad([-2, 0.04, 0], [-2, 0.04, length], [2, 0.04, length], [2, 0.04, 0], PROP.water);
  for (let z = 0; z <= length + 1e-6; z += 4)
    tube(b, [4.4, 1.6, z], [4.4, 2.6, z], 0.04, PROP.galvanized);
  ribbon(b, [4.4, 2.5, 0], [4.4, 2.5, length], 0.08, PROP.galvanized);
  ribbon(b, [4.4, 2.0, 0], [4.4, 2.0, length], 0.08, PROP.galvanized);
  // the check gate
  const zg = length / 2;
  for (const s of [-1, 1] as const) {
    const [a, c] = s > 0 ? [2.3, 3.0] : [-3.0, -2.3];
    slab(b, [a, 0, zg - 0.5], [c, 2.4, zg + 0.5], PROP.concrete, true);
    b.cone([s * 1.0, 2.55, zg], 0.25, 0.16, 0.35, 4, PROP.rust, Math.PI / 4);
  }
  slab(b, [-2.3, 0.3, zg - 0.2], [2.3, 2.0, zg + 0.2], PROP.galvanized, true);
  slab(b, [-3.0, 2.4, zg - 0.6], [3.0, 2.55, zg + 0.6], PROP.steelGray);
  for (const z of [zg - 0.55, zg + 0.55])
    ribbon(b, [-3.0, 2.9, z], [3.0, 2.9, z], 0.07, PROP.galvanized);
}

const family = 'structure';
export const structureProps: PropSpec[] = [
  {
    id: 'trussBridge:1',
    family,
    budget: 400,
    size: [6.4, 14.7, 43.8],
    build: (b) => trussBridge(b, 1),
  },
  {
    id: 'trussBridge:3',
    family,
    budget: 1000,
    size: [6.4, 14.7, 123.8],
    build: (b) => trussBridge(b, 3),
  },
  { id: 'concreteBridge', family, budget: 180, size: [8.3, 1.55, 12.5], build: concreteBridge },
  { id: 'narrowBridge', family, budget: 160, size: [8.4, 2.05, 12.4], build: narrowBridge },
  { id: 'diversionDam', family, budget: 120, size: [22, 3.65, 23], build: diversionDam },
  { id: 'highwayOverpass', family, budget: 300, size: [75.6, 7.8, 49.2], build: highwayOverpass },
  {
    id: 'canalSegment',
    family,
    budget: 160,
    size: [14, 2.9, 12],
    build: (b) => canalSegment(b, 12),
  },
];
