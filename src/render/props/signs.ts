import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { ngon, nth, plate, PropBuilder, slab, beam } from './propKit';

type Pt = readonly [number, number];

/** Road-sign furniture. Every sign is blank or drawn with plain shapes: there is no lettering. */

const mirror = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]): Pt => [-x, y]).reverse();

/** A thick polyline as one quad per segment, counter-clockwise from the front. */
function thickPath(pts: readonly Pt[], w: number): Pt[][] {
  const quads: Pt[][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = nth(pts, i);
    const [x1, y1] = nth(pts, i + 1);
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = (-(y1 - y0) / len) * (w / 2);
    const ny = ((x1 - x0) / len) * (w / 2);
    quads.push([
      [x0 - nx, y0 - ny],
      [x1 - nx, y1 - ny],
      [x1 + nx, y1 + ny],
      [x0 + nx, y0 + ny],
    ]);
  }
  return quads;
}

function arrowHead(tip: Pt, dir: Pt, len: number, half: number): Pt[] {
  const [dx, dy] = dir;
  const base: Pt = [tip[0] - dx * len, tip[1] - dy * len];
  return [
    [base[0] + dy * half, base[1] - dx * half],
    tip,
    [base[0] - dy * half, base[1] + dx * half],
  ];
}

/** A steel post behind a sign, from the ground to `top`. */
function signPost(b: PropBuilder, x: number, top: number, halfWidth = 0.035): void {
  slab(b, [x - halfWidth, 0, -0.075], [x + halfWidth, top, -0.005], PROP.steelDark, true);
}

const STOP_R = 0.375 / Math.cos(Math.PI / 8);
const SIGN_CENTER = 2.1;

/** A stop sign: red octagon with a white rim, 0.75 m across, on a steel post. */
export function stopSign(b: PropBuilder): void {
  signPost(b, 0, SIGN_CENTER + 0.3);
  plate(b, ngon(0, SIGN_CENTER, STOP_R, 8, Math.PI / 8), 0, PROP.signWhite, PROP.signBack);
  plate(b, ngon(0, SIGN_CENTER, STOP_R * 0.9, 8, Math.PI / 8), 0.01, PROP.signRed);
}

export const DIAMOND_VARIANTS = [
  'arrowLeft',
  'arrowRight',
  'curveLeft',
  'curveRight',
  'narrowBridge',
] as const;
export type DiamondVariant = (typeof DIAMOND_VARIANTS)[number];

const ARROW_RIGHT: Pt[][] = [
  [
    [-0.25, -0.05],
    [0.05, -0.05],
    [0.05, 0.05],
    [-0.25, 0.05],
  ],
  arrowHead([0.29, 0], [1, 0], 0.24, 0.17),
];
const CURVE_RIGHT: Pt[][] = [
  ...thickPath(
    [
      [-0.12, -0.3],
      [-0.12, -0.04],
      [0.0, 0.12],
      [0.12, 0.17],
    ],
    0.08,
  ),
  arrowHead([0.3, 0.2], [0.95, 0.31], 0.2, 0.15),
];
const BRIDGE: Pt[][] = [
  [
    [-0.3, -0.3],
    [-0.2, -0.3],
    [-0.1, 0.3],
    [-0.2, 0.3],
  ],
  [
    [0.3, -0.3],
    [0.2, 0.3],
    [0.1, 0.3],
    [0.2, -0.3],
  ].reverse() as unknown as Pt[],
];
const flip = (shapes: Pt[][]): Pt[][] => shapes.map(mirror);

function diamondMarks(variant: DiamondVariant): Pt[][] {
  switch (variant) {
    case 'arrowRight':
      return ARROW_RIGHT;
    case 'arrowLeft':
      return flip(ARROW_RIGHT);
    case 'curveRight':
      return CURVE_RIGHT;
    case 'curveLeft':
      return flip(CURVE_RIGHT);
    case 'narrowBridge':
      return BRIDGE;
  }
}

/** A yellow diamond warning sign, 0.75 m a side, with a black symbol drawn from plain polygons. */
export function diamondSign(b: PropBuilder, variant: DiamondVariant): void {
  const r = 0.75 / Math.SQRT2;
  signPost(b, 0, SIGN_CENTER);
  plate(b, ngon(0, SIGN_CENTER, r, 4, 0), 0, PROP.signBlack, PROP.signBack);
  plate(b, ngon(0, SIGN_CENTER, r * 0.93, 4, 0), 0.008, PROP.signYellow);
  for (const shape of diamondMarks(variant)) {
    plate(
      b,
      shape.map(([x, y]): Pt => [x, y + SIGN_CENTER]),
      0.016,
      PROP.signBlack,
    );
  }
}

/** A curve-marking chevron board: a yellow plate with a black chevron, 0.76 m by 0.9 m. */
export function chevronBoard(b: PropBuilder): void {
  const cy = 1.65;
  signPost(b, 0, cy + 0.2);
  plate(
    b,
    [
      [-0.38, cy - 0.45],
      [0.38, cy - 0.45],
      [0.38, cy + 0.45],
      [-0.38, cy + 0.45],
    ],
    0,
    PROP.signBlack,
    PROP.signBack,
  );
  plate(
    b,
    [
      [-0.35, cy - 0.42],
      [0.35, cy - 0.42],
      [0.35, cy + 0.42],
      [-0.35, cy + 0.42],
    ],
    0.008,
    PROP.signYellow,
  );
  for (const arm of [
    [
      [-0.2, cy + 0.28],
      [0.18, cy],
    ],
    [
      [0.18, cy],
      [-0.2, cy - 0.28],
    ],
  ] as Pt[][]) {
    for (const q of thickPath(arm, 0.13)) plate(b, q, 0.016, PROP.signBlack);
  }
}

/** A blank green highway sign, 3.6 m by 1.8 m, on two steel posts, with a plain white border. */
export function highwaySign(b: PropBuilder): void {
  for (const x of [-1.2, 1.2])
    slab(b, [x - 0.05, 0, -0.12], [x + 0.05, 3.9, 0], PROP.steelDark, true);
  slab(b, [-1.8, 2.0, 0], [1.8, 3.8, 0.06], PROP.signGreen, true);
  const z = 0.065;
  const [x0, x1, y0, y1, t] = [-1.7, 1.7, 2.1, 3.7, 0.04];
  b.quad([x0, y1 - t, z], [x1, y1 - t, z], [x1, y1, z], [x0, y1, z], PROP.signWhite);
  b.quad([x0, y0, z], [x1, y0, z], [x1, y0 + t, z], [x0, y0 + t, z], PROP.signWhite);
  b.quad([x0, y0, z], [x0 + t, y0, z], [x0 + t, y1, z], [x0, y1, z], PROP.signWhite);
  b.quad([x1 - t, y0, z], [x1, y0, z], [x1, y1, z], [x1 - t, y1, z], PROP.signWhite);
}

/** A white mile post with a plain green tab. */
export function mileMarker(b: PropBuilder): void {
  slab(b, [-0.05, 0, -0.025], [0.05, 0.9, 0.025], PROP.signWhite, true);
  b.quad(
    [-0.04, 0.55, 0.027],
    [0.04, 0.55, 0.027],
    [0.04, 0.85, 0.027],
    [-0.04, 0.85, 0.027],
    PROP.signGreen,
  );
}

const MAILBOX = [0x2f4f7a, 0x9aa09c, 0x1d1d20, 0xb53d31] as const;

/** Four rural mailboxes side by side on a beam on one post. */
export function mailboxCluster(b: PropBuilder): void {
  slab(b, [-0.05, 0, -0.05], [0.05, 1.0, 0.05], PROP.postWood, true);
  beam(b, [-0.7, 1.05, 0], [0.7, 1.05, 0], 0.1, 0.1, PROP.postWood, true);
  MAILBOX.forEach((color, i) => {
    const x = -0.51 + i * 0.34;
    slab(b, [x - 0.11, 1.1, -0.1], [x + 0.11, 1.35, 0.4], color, true);
  });
}

const family = 'sign';
export const signProps: PropSpec[] = [
  { id: 'stopSign', family, budget: 40, size: [0.75, 2.4, 0.09], build: stopSign },
  ...DIAMOND_VARIANTS.map((v): PropSpec => ({
    id: `diamondSign:${v}`,
    family,
    budget: 40,
    size: [1.06, 2.63, 0.09],
    build: (b) => diamondSign(b, v),
  })),
  { id: 'chevronBoard', family, budget: 40, size: [0.76, 2.1, 0.09], build: chevronBoard },
  { id: 'highwaySign', family, budget: 50, size: [3.6, 3.9, 0.19], build: highwaySign },
  { id: 'mileMarker', family, budget: 20, size: [0.1, 0.9, 0.05], build: mileMarker },
  { id: 'mailboxCluster', family, budget: 64, size: [1.4, 1.35, 0.5], build: mailboxCluster },
];
