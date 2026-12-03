import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import type { PropBuilder } from './propKit';
import { plate, slab } from './propKit';
import { bolt, chamfer, diamondFrame, rim, signPost, SIGN_CENTER } from './signs';

type Pt = readonly [number, number];

/*
 * The signs of a foothill county road, drawn with plain shapes like the rest: a curve warning with its advisory
 * speed plate, a cattle crossing, a county route shield, a white paddle post with its reflector, and a pixel
 * lettering (a 5 by 7 font drawn as little squares) for the numbers and the few words on them. Lettering is only
 * what a county would put on a sign; no place names and no brands.
 */

/** A 5 by 7 pixel font: the letters and digits the signs and stands use. '#' is ink. */
const FONT: Readonly<Record<string, readonly string[]>> = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
};

/** How wide `text` is when drawn with pixels of side `px` (a one-pixel gap between letters). */
export const textWidth = (text: string, px: number): number => (text.length * 6 - 1) * px;

/**
 * Pixel lettering on a sign's face: `text` centered on `cx`, its baseline at `y0`, pixels `px` metres square,
 * at depth `z`, facing +z. Characters the font lacks are left blank.
 */
export function pixelText(
  b: PropBuilder,
  text: string,
  cx: number,
  y0: number,
  px: number,
  color: number,
  z: number,
): void {
  let x = cx - textWidth(text, px) / 2;
  for (const ch of text) {
    const rows = FONT[ch];
    if (rows) {
      rows.forEach((row, r) => {
        for (let c = 0; c < 5; c++) {
          if (row[c] !== '#') continue;
          const [x0, x1] = [x + c * px, x + (c + 1) * px];
          const [y1, y2] = [y0 + (6 - r) * px, y0 + (7 - r) * px];
          b.quad([x0, y1, z], [x1, y1, z], [x1, y2, z], [x0, y2, z], color);
        }
      });
    }
    x += 6 * px;
  }
}

/** A yellow curve warning with an advisory speed plate hung under it: "35" over "MPH", on the same post. */
export function curveAdvisory(b: PropBuilder, turn: 'left' | 'right'): void {
  diamondFrame(b);
  // The curve arrow, as the plain curve signs draw it (reuse its marks through the library builder).
  curveMarks(b, turn);
  const cy = SIGN_CENTER - 0.53 - 0.36;
  const board: Pt[] = [
    [-0.34, cy - 0.27],
    [0.34, cy - 0.27],
    [0.34, cy + 0.27],
    [-0.34, cy + 0.27],
  ];
  plate(b, chamfer(board, 0.05), 0, PROP.signBlack, PROP.signBack);
  rim(b, chamfer(board, 0.05), PROP.signBack);
  plate(
    b,
    chamfer(
      [
        [-0.315, cy - 0.245],
        [0.315, cy - 0.245],
        [0.315, cy + 0.245],
        [-0.315, cy + 0.245],
      ],
      0.04,
    ),
    0.008,
    PROP.signYellow,
  );
  pixelText(b, '35', 0, cy - 0.07, 0.034, PROP.signBlack, 0.016);
  pixelText(b, 'MPH', 0, cy - 0.235, 0.019, PROP.signBlack, 0.016);
  for (const [x, y] of [
    [-0.28, cy - 0.22],
    [0.28, cy - 0.22],
  ] as const)
    bolt(b, x, y, 0.012);
  // The post carries the lower plate too.
  slab(
    b,
    [-0.035, SIGN_CENTER - 0.9, -0.075],
    [0.035, SIGN_CENTER - 0.5, -0.005],
    PROP.steelDark,
    true,
  );
}

/** The curve symbol of the curve warning (a bent arrow), in the sign's black, on the diamond's face. */
function curveMarks(b: PropBuilder, turn: 'left' | 'right'): void {
  const k = turn === 'right' ? 1 : -1;
  const at = (x: number, y: number): Pt => [k * x, y + SIGN_CENTER];
  const arm: Pt[][] = [
    [at(-0.1, -0.3), at(-0.1, -0.04), at(0.06, 0.1), at(0.2, 0.14)].map((p) => p) as Pt[],
  ];
  // A thick path as quads, one per segment.
  for (const path of arm) {
    for (let i = 0; i + 1 < path.length; i++) {
      const [x0, y0] = path[i]!;
      const [x1, y1] = path[i + 1]!;
      const len = Math.hypot(x1 - x0, y1 - y0);
      const nx = (-(y1 - y0) / len) * 0.045;
      const ny = ((x1 - x0) / len) * 0.045;
      const quad: Pt[] = [
        [x0 - nx, y0 - ny],
        [x1 - nx, y1 - ny],
        [x1 + nx, y1 + ny],
        [x0 + nx, y0 + ny],
      ];
      plate(b, k > 0 ? quad : [...quad].reverse(), 0.016, PROP.signBlack);
    }
  }
  const [tx, ty] = at(0.3, 0.16);
  plate(
    b,
    k > 0
      ? [
          [tx - 0.13, ty - 0.11],
          [tx, ty],
          [tx - 0.13, ty + 0.11],
        ]
      : [
          [tx + 0.13, ty - 0.11],
          [tx + 0.13, ty + 0.11],
          [tx, ty],
        ],
    0.016,
    PROP.signBlack,
  );
}

/** A yellow diamond with a black cow in profile: body, head, four legs, a tail. */
export function cattleCrossing(b: PropBuilder): void {
  diamondFrame(b);
  const c = SIGN_CENTER;
  const box = (x0: number, y0: number, x1: number, y1: number): void =>
    plate(
      b,
      [
        [x0, c + y0],
        [x1, c + y0],
        [x1, c + y1],
        [x0, c + y1],
      ],
      0.016,
      PROP.signBlack,
    );
  box(-0.2, -0.06, 0.14, 0.1); // body
  box(0.14, 0.0, 0.26, 0.11); // neck and shoulder
  box(0.22, 0.02, 0.32, 0.12); // head
  box(0.3, 0.1, 0.34, 0.15); // horn
  for (const x of [-0.18, -0.1, 0.06, 0.12]) box(x - 0.015, -0.2, x + 0.015, -0.06); // legs
  box(-0.24, 0.02, -0.2, 0.1); // tail root
  box(-0.26, -0.1, -0.23, 0.05); // tail
}

/** A county route shield: a white pentagon with a black border and "E6" on it, on one post, 0.6 m wide. */
export function countyShield(b: PropBuilder): void {
  const cy = 2.0;
  signPost(b, 0, cy + 0.1);
  const shield: Pt[] = [
    [-0.3, cy + 0.32],
    [-0.3, cy - 0.1],
    [0, cy - 0.34],
    [0.3, cy - 0.1],
    [0.3, cy + 0.32],
  ];
  plate(b, shield, 0, PROP.signBlack, PROP.signBack);
  rim(b, shield, PROP.signBack);
  plate(
    b,
    [
      [-0.26, cy + 0.28],
      [-0.26, cy - 0.09],
      [0, cy - 0.29],
      [0.26, cy - 0.09],
      [0.26, cy + 0.28],
    ],
    0.008,
    PROP.signWhite,
  );
  pixelText(b, 'E6', 0, cy - 0.08, 0.05, PROP.signBlack, 0.016);
  for (const [x, y] of [
    [-0.2, cy + 0.22],
    [0.2, cy + 0.22],
  ] as const)
    bolt(b, x, y, 0.012);
}

/** A white flexible paddle post, 1.1 m, with a silver reflector near the top and a black band below it. */
export function paddlePost(b: PropBuilder): void {
  slab(b, [-0.04, 0, -0.012], [0.04, 1.1, 0.012], PROP.signWhite, true);
  slab(b, [-0.035, 0.84, 0.012], [0.035, 0.98, 0.02], PROP.galvanized, true);
  slab(b, [-0.04, 0.6, -0.013], [0.04, 0.7, 0.013], PROP.signBlack, true);
  slab(b, [-0.06, 0, -0.04], [0.06, 0.05, 0.04], PROP.concrete, true);
}

const family = 'sign';
export const rangeSignProps: PropSpec[] = [
  ...(['left', 'right'] as const).map((t): PropSpec => ({
    id: `curveAdvisory:${t}`,
    family,
    budget: 520,
    size: [0.9, 2.55, 0.15],
    build: (b) => curveAdvisory(b, t),
  })),
  { id: 'cattleCrossing', family, budget: 300, size: [0.9, 2.55, 0.15], build: cattleCrossing },
  { id: 'countyShield', family, budget: 300, size: [0.6, 2.3, 0.15], build: countyShield },
  { id: 'paddlePost', family, budget: 40, size: [0.12, 1.1, 0.08], build: paddlePost },
];
