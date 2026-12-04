import { blobRings, Lump, tubeRings, type V3 } from '../lump';
import { shade } from '../riderRound';
import { rbox } from '../vehicleKit';

/*
 * The feed zone's things, built like the riders and the vehicles: smooth lofted parts in one indexed
 * lump each (vertex colors, smooth normals), drawn in the riders' own material. Crisp things (canvas,
 * cloth) are flat-shaded patches with real thickness and edges; round things (bottles, coolers,
 * barrels, poles) are lofts. Modelled in life metres facing the road (x across, z along, y up);
 * the world draws them at the riders' scale. Each has a near and a cheap far version.
 */

/** Plain colors. */
const POLE = 0xb4b8bf;
const GUY = 0xe8e4d6;
const FOOT = 0x42454c;
const LID = 0xeceae2;
const DARK = 0x2a2d33;
const BARREL = 0x3f5f46;
const CLOTH_TOP = 0xf4efe4;

/** A round tube between two points, open ended (its ends sit inside other parts). */
function tube(lump: Lump, a: V3, b: V3, r: number, color: number, sides = 6): void {
  lump.loft(
    tubeRings(a, b, [
      { t: 0, r, color },
      { t: 1, r, color },
    ]),
    sides,
  );
}

/** The cap of a bottle and its colors. */
const BOTTLE_CAP = 0x2a2d30;

/** Adds a cycling bottle standing on `base`, 18.7 cm tall: rounded foot, body, shoulder, neck, cap. */
export function addBottle(lump: Lump, base: V3, color: number, near = true): void {
  const ring = (y: number, r: number, c: number) => ({
    c: [base[0], base[1] + y, base[2]] as V3,
    u: [r, 0, 0] as V3,
    v: [0, 0, r] as V3,
    color: c,
  });
  const rings = near
    ? [
        ring(0, 0, color),
        ring(0.004, 0.028, color),
        ring(0.12, 0.034, color),
        ring(0.146, 0.022, color),
        // The cap screws on with a hard line, not a blend from the bottle's color.
        ring(0.15, 0.019, color),
        ring(0.15, 0.019, BOTTLE_CAP),
        ring(0.168, 0.015, BOTTLE_CAP),
        ring(0.186, 0.016, BOTTLE_CAP),
        ring(0.187, 0, BOTTLE_CAP),
      ]
    : [
        ring(0, 0, color),
        ring(0.01, 0.033, color),
        ring(0.14, 0.033, color),
        ring(0.15, 0.02, color),
        ring(0.15, 0.02, BOTTLE_CAP),
        ring(0.187, 0.015, BOTTLE_CAP),
        ring(0.188, 0, BOTTLE_CAP),
      ];
  lump.loft(rings, near ? 6 : 4);
}

/** A cycling bottle standing on y = 0 (the one a handler holds). */
export function bottleLump(color: number, near = true): Lump {
  const lump = new Lump();
  addBottle(lump, [0, 0, 0], color, near);
  return lump;
}

/** The pop-up tent's four corners as (across, z) signs, in the order the plan lists its legs (z is against the way the road runs). */
const CORNERS: readonly (readonly [number, number])[] = [
  [-1, 1],
  [-1, -1],
  [1, -1],
  [1, 1],
];
/** The tent in life metres: legs 3 m apart, the frame's top 2.3 m up, the peak 3.05. */
export const TENT = { half: 1.5, rail: 2.3, peak: 3.05, overhang: 0.25 } as const;

/**
 * A pop-up tent: four round legs with feet (each its own length, down to `drops[i]` below the
 * highest corner), a frame rail round the top, a canvas roof that sags between its corners with
 * alternating bands, a scalloped valance, guy lines to stakes, a finial. `drops` follow `CORNERS`.
 */
export function tentLump(color: number, drops: readonly number[], near = true): Lump {
  const lump = new Lump();
  const { half, rail, peak, overhang } = TENT;
  const sides = near ? 6 : 4;
  const corner = (i: number, y: number, h: number = half): V3 => {
    const [l, a] = CORNERS[i]!;
    return [l * h, y, a * h];
  };
  for (let i = 0; i < 4; i++) {
    const drop = drops[i] ?? 0;
    tube(lump, corner(i, -drop), corner(i, rail), near ? 0.028 : 0.04, POLE, sides);
    if (near) lump.loft(blobRings(corner(i, -drop + 0.02), [0.1, 0.02, 0.1], 2, FOOT), 6);
  }
  if (near) {
    for (let i = 0; i < 4; i++)
      tube(lump, corner(i, rail), corner((i + 1) % 4, rail), 0.02, POLE, 5);
  }
  // The roof: each face a grid from the peak to its eave, sagging between the corners.
  const apex: V3 = [0, peak, 0];
  const cells = near ? 4 : 1;
  const stripe = shade(color, 1.12);
  const eave = (i: number): V3 => corner(i, rail - 0.02, half + overhang);
  for (let i = 0; i < 4; i++) {
    const [e0, e1] = [eave(i), eave((i + 1) % 4)];
    const grid: V3[][] = [];
    for (let r = 0; r <= cells; r++) {
      const row: V3[] = [];
      for (let c = 0; c <= cells; c++) {
        // The grid starts a little way down from the peak, so no cell collapses to a point.
        const t = 0.06 + (0.94 * r) / cells;
        const along = c / cells;
        const edge: V3 = [
          e0[0] + (e1[0] - e0[0]) * along,
          e0[1] + (e1[1] - e0[1]) * along,
          e0[2] + (e1[2] - e0[2]) * along,
        ];
        // Sag: the canvas hangs between its ribs, most at the middle of the edge.
        const sag = near ? 0.12 * Math.sin(Math.PI * along) * t : 0;
        row.push([
          apex[0] + (edge[0] - apex[0]) * t,
          apex[1] + (edge[1] - apex[1]) * t - sag,
          apex[2] + (edge[2] - apex[2]) * t,
        ]);
      }
      grid.push(row);
    }
    const mid: V3 = [(e0[0] + e1[0]) / 2, 1.2, (e0[2] + e1[2]) / 2];
    lump.patch(grid, (r, c) => ((r + c) % 2 === 0 ? color : stripe), mid);
    if (near) {
      // The valance: a scalloped band hanging off the eave, deeper and shallower in turn.
      const top: V3[] = [];
      const low: V3[] = [];
      for (let c = 0; c <= 8; c++) {
        const t = c / 8;
        const p: V3 = [e0[0] + (e1[0] - e0[0]) * t, e0[1], e0[2] + (e1[2] - e0[2]) * t];
        const out: V3 = [mid[0], 0, mid[2]];
        const n = Math.hypot(out[0], out[2]) || 1;
        const push = 0.03;
        top.push([p[0] + (out[0] / n) * push, p[1], p[2] + (out[2] / n) * push]);
        low.push([
          p[0] + (out[0] / n) * push,
          p[1] - (c % 2 === 0 ? 0.26 : 0.14),
          p[2] + (out[2] / n) * push,
        ]);
      }
      lump.patch([top, low], (_r, c) => (c % 2 === 0 ? stripe : color), [mid[0], 0, mid[2]]);
      // A guy line to a stake, off each corner.
      const [l, a] = CORNERS[i]!;
      const ground: V3 = [l * (half + 0.75), -(drops[i] ?? 0), a * (half + 0.75)];
      tube(lump, eave(i), ground, 0.007, GUY, 4);
      tube(
        lump,
        ground,
        [ground[0] + l * 0.05, ground[1] + 0.18, ground[2] + a * 0.05],
        0.012,
        POLE,
        5,
      );
    }
  }
  lump.loft(blobRings([0, peak + 0.02, 0], [0.05, 0.07, 0.05], 2, POLE), near ? 6 : 4);
  return lump;
}

/**
 * A trestle table with a cloth that overhangs its top and hangs in folds to just off the ground.
 * 0.92 across, 2.24 along, 0.76 high. The near one has a skirt of cells with a rippled hem.
 */
export function tableLump(cloth: number, bottleColors: readonly number[], near = true): Lump {
  const lump = new Lump();
  const [hx, hz, h] = [0.46, 1.12, 0.76];
  rbox(lump, [0, h - 0.02, 0], [hx + 0.04, 0.025, hz + 0.04], CLOTH_TOP, {
    bevel: 0.025,
    sides: near ? 8 : 4,
    lite: !near,
  });
  // The skirt: four sides from the top edge down to 0.12 m off the ground.
  const sides: { from: V3; to: V3; n: V3; cols: number }[] = [
    { from: [-hx - 0.05, 0, -hz - 0.05], to: [-hx - 0.05, 0, hz + 0.05], n: [-1, 0, 0], cols: 10 },
    { from: [hx + 0.05, 0, -hz - 0.05], to: [hx + 0.05, 0, hz + 0.05], n: [1, 0, 0], cols: 10 },
    { from: [-hx - 0.05, 0, -hz - 0.05], to: [hx + 0.05, 0, -hz - 0.05], n: [0, 0, -1], cols: 5 },
    { from: [-hx - 0.05, 0, hz + 0.05], to: [hx + 0.05, 0, hz + 0.05], n: [0, 0, 1], cols: 5 },
  ];
  const hem = shade(cloth, 0.82);
  if (near) {
    // A zigzag row of bottles along the top.
    for (let k = 0; k < 8; k++) {
      addBottle(
        lump,
        [k % 2 === 0 ? 0.16 : -0.16, h + 0.005, -0.95 + k * 0.27],
        bottleColors[k % bottleColors.length]!,
        true,
      );
    }
  }
  for (const s of sides) {
    const cols = near ? s.cols : 1;
    const top: V3[] = [];
    const mid: V3[] = [];
    const low: V3[] = [];
    for (let c = 0; c <= cols; c++) {
      const t = c / cols;
      const p: V3 = [
        s.from[0] + (s.to[0] - s.from[0]) * t,
        0,
        s.from[2] + (s.to[2] - s.from[2]) * t,
      ];
      // Folds: the hem stands out and in along the cloth.
      const ripple = near ? 0.07 * Math.sin(c * 2.4) : 0;
      const at = (y: number, out: number): V3 => [p[0] + s.n[0] * out, y, p[2] + s.n[2] * out];
      top.push(at(h - 0.03, 0));
      mid.push(at(h * 0.55, ripple * 0.6));
      low.push(at(0.12, ripple + 0.01));
    }
    lump.patch(
      near ? [top, mid, low] : [top, low],
      (r, c) => (near && c % 2 === 1 ? hem : r === 1 && near ? shade(cloth, 0.94) : cloth),
      s.n,
    );
  }
  return lump;
}

/**
 * A rounded cooler: a body with a band round it, a white lid, a carrying handle on top and a drain
 * plug at the foot. 0.54 across, 0.86 along, 0.44 high.
 */
export function coolerLump(color: number, near = true): Lump {
  const lump = new Lump();
  const sides = near ? 8 : 6;
  rbox(lump, [0, 0.19, 0], [0.27, 0.19, 0.43], color, { bevel: 0.06, sides, lite: !near });
  rbox(lump, [0, 0.41, 0], [0.285, 0.035, 0.445], LID, { bevel: 0.03, sides, lite: !near });
  if (near) {
    rbox(lump, [0, 0.2, 0], [0.275, 0.04, 0.435], shade(color, 0.75), { bevel: 0.02, sides: 6 });
    // The handle: a bar standing on two posts.
    tube(lump, [-0.1, 0.43, 0], [-0.1, 0.52, 0], 0.014, DARK, 5);
    tube(lump, [0.1, 0.43, 0], [0.1, 0.52, 0], 0.014, DARK, 5);
    tube(lump, [-0.1, 0.52, 0], [0.1, 0.52, 0], 0.016, DARK, 5);
    lump.loft(blobRings([0, 0.06, 0.44], [0.03, 0.03, 0.02], 2, DARK), 6);
    // Two rope handles at the ends.
    for (const z of [-1, 1])
      tube(lump, [-0.08, 0.3, z * 0.44], [0.08, 0.3, z * 0.44], 0.012, DARK, 5);
  }
  return lump;
}

/** A plastic crate with slots, a rim, and `bottles` standing in it (near only). */
export function crateLump(color: number, bottleColors: readonly number[], near = true): Lump {
  const lump = new Lump();
  rbox(lump, [0, 0.14, 0], [0.22, 0.14, 0.3], color, {
    bevel: 0.03,
    sides: near ? 8 : 6,
    lite: !near,
  });
  if (near) {
    const rim = shade(color, 0.85);
    const [hx, hz] = [0.225, 0.305];
    const corners: V3[] = [
      [-hx, 0.285, -hz],
      [hx, 0.285, -hz],
      [hx, 0.285, hz],
      [-hx, 0.285, hz],
    ];
    for (let i = 0; i < 4; i++) tube(lump, corners[i]!, corners[(i + 1) % 4]!, 0.014, rim, 5);
    // The slots in its sides: dark decals.
    const slot = (u0: number, u1: number, fixed: number, alongZ: boolean, n: V3): void => {
      const [y0, y1] = [0.07, 0.13];
      const p = (u: number, y: number): V3 => (alongZ ? [fixed, y, u] : [u, y, fixed]);
      lump.patch(
        [
          [p(u0, y0), p(u1, y0)],
          [p(u0, y1), p(u1, y1)],
        ],
        () => DARK,
        n,
      );
    };
    for (const k of [-0.18, 0, 0.18]) {
      slot(k - 0.06, k + 0.06, 0.2205, true, [1, 0, 0]);
      slot(k - 0.06, k + 0.06, -0.2205, true, [-1, 0, 0]);
    }
    bottleColors.slice(0, 4).forEach((c, i) => {
      addBottle(lump, [i % 2 === 0 ? -0.09 : 0.09, 0.2, i < 2 ? -0.1 : 0.12], c, true);
    });
  }
  return lump;
}

/** A trash barrel: a tapered drum with a rolled rim and two bands, 0.88 high, 0.56 across. */
export function barrelLump(near = true): Lump {
  const lump = new Lump();
  const ring = (y: number, r: number, color: number) => ({
    c: [0, y, 0] as V3,
    u: [r, 0, 0] as V3,
    v: [0, 0, r] as V3,
    color,
  });
  const band = shade(BARREL, 0.7);
  const rows = near
    ? [
        ring(0, 0, BARREL),
        ring(0.01, 0.22, BARREL),
        ring(0.05, 0.245, BARREL),
        ring(0.3, 0.26, band),
        ring(0.33, 0.265, BARREL),
        ring(0.55, 0.27, BARREL),
        ring(0.58, 0.275, band),
        ring(0.83, 0.285, BARREL),
        ring(0.87, 0.3, DARK),
        ring(0.885, 0.27, DARK),
        ring(0.885, 0.2, shade(DARK, 0.6)),
        ring(0.7, 0.19, shade(DARK, 0.5)),
      ]
    : [
        ring(0, 0, BARREL),
        ring(0.02, 0.24, BARREL),
        ring(0.86, 0.29, BARREL),
        ring(0.885, 0.29, DARK),
        ring(0.886, 0, DARK),
      ];
  lump.loft(rows, near ? 12 : 7);
  return lump;
}
