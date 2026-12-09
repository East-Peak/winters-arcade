import { hash2 } from '../noise';
import type { Vec3 } from '../meshBuilder';
import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { BOX_FACES, extrudeZ, PropBuilder, ribbon, solid, tint, tube } from './propKit';

/** Rocks, a road cut, a dead tree, a bird. Origin at the base; runs go along z with the face toward +x. */

const rockTone = (n: Vec3): number =>
  n[1] > 0.65 ? PROP.rockLight : n[1] > 0.15 ? PROP.rockMid : PROP.rockDark;

/** One chunky rock: a jittered, tapering block `w` by `h` by `d` standing on y = 0 at (cx, cz). */
function rock(
  b: PropBuilder,
  cx: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  seed: number,
): void {
  const jit = (i: number): number => 1 + (hash2(i, seed, 11) - 0.5) * 0.3;
  const [hx, hz] = [w / 2, d / 2];
  h *= Math.max(...[4, 6, 12, 14].map((i) => 0.82 + 0.18 * hash2(i, seed, 5)));
  const top = 0.48 + hash2(seed, 7, 8) * 0.48;
  const verts: Vec3[] = [
    [cx - hx * jit(0), 0, cz - hz * jit(1)],
    [cx + hx * jit(2), 0, cz - hz * jit(3)],
    [cx + hx * top * jit(4), h * 0.66, cz - hz * top * jit(5)],
    [cx - hx * top * jit(6), h, cz - hz * top * jit(7)],
    [cx - hx * jit(8), 0, cz + hz * jit(9)],
    [cx + hx * jit(10), 0, cz + hz * jit(11)],
    [cx + hx * top * jit(12), h * (0.48 + 0.2 * hash2(12, seed, 5)), cz + hz * top * jit(13)],
    [cx - hx * top * jit(14), h * 0.85, cz + hz * top * jit(15)],
  ];
  for (const i of [2, 3, 6, 7]) {
    const v = verts[i]!;
    verts[i] = [v[0] + w * 0.08 * Math.sin(seed * 2), v[1], v[2] + d * 0.09 * Math.cos(seed * 3)];
  }
  solid(b, verts, BOX_FACES, PROP.rockMid, { hideBottom: true, colorOf: rockTone });
}

const ROCKS: readonly (readonly [number, number, number, number, number])[][] = [
  [
    [0, 0, 3.6, 2.8, 3.2],
    [2.8, 1.2, 2.2, 1.8, 2.0],
    [-1.8, 2.0, 1.6, 1.2, 1.5],
  ],
  [
    [0, 0, 2.8, 4.6, 2.4],
    [1.8, -0.5, 2.0, 3.0, 2.0],
    [-1.4, 1.2, 1.6, 1.8, 1.6],
  ],
  [
    [0, 0, 6.0, 2.2, 2.6],
    [-2.0, 1.8, 2.2, 1.4, 1.8],
    [2.6, 1.6, 1.8, 1.2, 1.6],
  ],
];

/** A rock outcrop of three blocks: 0 boulders, 1 a tall crag, 2 a low ledge. */
export function rockOutcrop(b: PropBuilder, variant: 0 | 1 | 2): void {
  ROCKS[variant]?.forEach(([cx, cz, w, h, d], i) => rock(b, cx, cz, w, h, d, variant * 7 + i + 1));
}

/**
 * A cluster of boulders in all sizes, one large and the rest smaller around it, some half sunk, spread over about
 * 7 by 5 m: not a single gray lump. Three variants.
 */
export function boulderCluster(b: PropBuilder, variant: 0 | 1 | 2): void {
  const n = 6 + variant;
  for (let i = 0; i < n; i++) {
    const a = hash2(i, variant, 21) * Math.PI * 2;
    const r = i === 0 ? 0 : 1.2 + hash2(i, variant, 22) * 2.2;
    // The first is the big one; the others fall off in size with their number.
    const size = i === 0 ? 2.2 + variant * 0.3 : 0.5 + hash2(i, variant, 23) * 1.0;
    const w = size * (0.9 + hash2(i, variant, 24) * 0.5);
    const h = size * (0.55 + hash2(i, variant, 25) * 0.45);
    rock(
      b,
      Math.cos(a) * r * 1.4,
      Math.sin(a) * r,
      w,
      h,
      size * (0.8 + hash2(i, variant, 26) * 0.4),
      variant * 11 + i + 40,
    );
  }
}

/**
 * A road-cut bank, 12 m long (z), 3.2 m high, in three sloped benches of ground-colored earth, one band of tan, under dry grass.
 * The foot of the bank is at x = 0 and the hill rises toward -x, so the face looks toward +x (the
 * road). It slopes back about 1 in 2.2 and is low enough to read as a bank, not a wall.
 */
export function roadCut(b: PropBuilder): void {
  // Each third of the run steps the face in or out and changes where the benches fall.
  const thirds: { face: number; heights: [number, number, number] }[] = [
    { face: 0, heights: [1.1, 2.2, 3.2] },
    { face: -0.7, heights: [1.2, 2.3, 3.2] },
    { face: -0.3, heights: [1, 2.1, 3.2] },
  ];
  const runs = [2.4, 2.4, 2.2];
  thirds.forEach(({ face, heights }, segment) => {
    const [z0, z1] = [segment * 4, segment * 4 + 4];
    let x = face;
    let y = 0;
    heights.forEach((top, bench) => {
      const highX = x - (runs[bench] ?? 2.2);
      // Mostly the color of the ground it stands in, with one band of tan earth showing.
      const faceTone = bench === 1 ? PROP.cutTan : tint(PROP.grassTop, 0.9);
      extrudeZ(
        b,
        [
          [x, y],
          [highX, top],
          [-12, top],
          [-12, y],
        ],
        z0,
        z1,
        PROP.cutTan,
        {
          hideBottom: true,
          colorOf: (n) =>
            Math.abs(n[2]) > 0.9
              ? tint(PROP.grassTop, 0.9)
              : n[1] > 0.95
                ? PROP.grassTop
                : n[0] > 0.3
                  ? faceTone
                  : PROP.cutDark,
        },
      );
      // the ledge: the next bench starts back from the top of this one
      x = highX - 0.6;
      y = top;
    });
  });
}

/** A dead snag: a silver-gray trunk, 7.5 m, with four broken branches. */
export function deadSnag(b: PropBuilder): void {
  b.cone([0, 0, 0], 0.32, 0.12, 7.5, 5, PROP.snag);
  const limbs: [Vec3, Vec3][] = [
    [
      [0, 4.2, 0],
      [1.5, 5.9, 0.3],
    ],
    [
      [0, 5.4, 0],
      [-1.3, 6.9, -0.2],
    ],
    [
      [0, 3.0, 0],
      [-1.0, 4.0, 0.4],
    ],
    [
      [0, 6.2, 0],
      [0.7, 7.3, 0.1],
    ],
  ];
  for (const [from, to] of limbs) tube(b, from, to, 0.09, PROP.snagDark);
}

/**
 * A soaring vulture seen from below or above: a flat dark silhouette, wings held in a shallow V,
 * wingspan 1.7 m. Its lowest point (the belly) is at y = 0; a placement pass lifts it into the sky.
 */
export function vulture(b: PropBuilder): void {
  const c = PROP.vulture;
  // body: a stretched octahedron
  solid(
    b,
    [
      [0, 0.06, 0.34],
      [0, 0.06, -0.3],
      [-0.09, 0.06, 0],
      [0.09, 0.06, 0],
      [0, 0.13, 0.02],
      [0, 0, 0.02],
    ],
    [
      [0, 2, 4],
      [0, 4, 3],
      [0, 2, 5],
      [0, 5, 3],
      [1, 2, 4],
      [1, 4, 3],
      [1, 2, 5],
      [1, 5, 3],
    ],
    c,
  );
  for (const s of [-1, 1]) {
    const wing: Vec3[] = [
      [s * 0.08, 0.05, 0.22],
      [s * 0.85, 0.3, 0.12],
      [s * 0.82, 0.3, -0.16],
      [s * 0.08, 0.05, -0.38],
    ];
    const [a, p, q, r] = wing as [Vec3, Vec3, Vec3, Vec3];
    b.quad(a, p, q, r, c).quad(a, r, q, p, c, 0.8);
    // the splayed fingers at the wing tip
    b.tri([s * 0.82, 0.3, 0.12], [s * 0.9, 0.31, 0.26], [s * 0.82, 0.3, 0.0], c).tri(
      [s * 0.82, 0.3, 0.12],
      [s * 0.82, 0.3, 0.0],
      [s * 0.9, 0.31, 0.26],
      c,
      0.8,
    );
  }
  // tail
  b.quad([-0.07, 0.06, -0.28], [0.07, 0.06, -0.28], [0.1, 0.06, -0.52], [-0.1, 0.06, -0.52], c);
  ribbon(b, [0, 0.06, -0.28], [0, 0.06, -0.52], 0.01, c);
}

const CLUSTER_SIZE = [
  [6.91, 1.64, 4.1],
  [6.05, 1.71, 5.98],
  [8.63, 2.26, 5.23],
] as const;
const family = 'nature';
export const natureProps: PropSpec[] = [
  {
    id: 'rockOutcrop:0',
    family,
    budget: 40,
    size: [6.55, 2.76, 4.26],
    build: (b) => rockOutcrop(b, 0),
  },
  {
    id: 'rockOutcrop:1',
    family,
    budget: 40,
    size: [5.09, 4.37, 3.52],
    build: (b) => rockOutcrop(b, 1),
  },
  {
    id: 'rockOutcrop:2',
    family,
    budget: 40,
    size: [6.78, 2.17, 3.98],
    build: (b) => rockOutcrop(b, 2),
  },
  ...([0, 1, 2] as const).map((v): PropSpec => ({
    id: `boulderCluster:${v}`,
    family,
    budget: 100,
    size: CLUSTER_SIZE[v],
    build: (b) => boulderCluster(b, v),
  })),
  { id: 'roadCut', family, budget: 100, size: [12, 3.2, 12], build: roadCut },
  { id: 'deadSnag', family, budget: 45, size: [2.89, 7.5, 0.79], build: deadSnag },
  { id: 'vulture', family, budget: 40, size: [1.8, 0.31, 0.86], build: vulture },
];
