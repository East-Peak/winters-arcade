import { toWorld } from '../track/query';
import type { Lake } from '../track/course';
import type { Track } from '../track/types';
import { smoothstep } from './noise';
import type { PropBuilder } from './props/propKit';
import { PROP } from './props/propPalette';
import type { Clear } from './treePlan';
import { facing } from './waterways';

/*
 * Reservoirs beside the road: a flat water surface below the road, the ground cut down to meet it,
 * a lighter band at the shore. The course says where (`course.water`: a stretch, a side, the near and
 * far shore at places along it); this turns that into a level, a ground and a mesh. Nothing here
 * is in a race, and a course with no water has none of it.
 */

/** Farthest the ground is cut for a lake from the road: the lake's own width, and a margin round it. */
export const LAKE_REACH = 700;
/** The water lies this far below the lowest road near it, metres. */
const BELOW_ROAD = 5;
/** The lake bed's depth under the water at 20 m from the shore, metres. */
const DEPTH = 6;
/** Width of the bank, down to the shore from the road side and out from it, metres. */
const BANK = 20;
/** Width of the lighter band along the near shore, metres. */
const SHORE_BAND = 12;
/** The surface is built in pieces this long along the road, metres. */
const STEP = 25;
/** The widest the water is drawn, from the near shore, metres. */
const MOST_WIDE = 450;
/** The road's height is read this far each way for the lowest, and the level averaged over this, metres. */
const LOW_WINDOW = 150;
const AVERAGE_WINDOW = 100;
const SHORE_COLOR = 0x8dbcb4;

export interface LakeSpan {
  readonly near: number;
  readonly far: number;
}

/** The near and far shore at `s` on the road, read between the rows of the lake's shore; null off its stretch. */
export function lakeSpanAt(lake: Lake, s: number): LakeSpan | null {
  if (s < lake.from || s > lake.to) return null;
  const rows = lake.shore;
  let i = 0;
  while (i < rows.length - 2 && (rows[i + 1] as readonly number[])[0]! < s) i++;
  const [s0, n0, f0] = rows[i] as readonly [number, number, number];
  const [s1, n1, f1] = rows[Math.min(i + 1, rows.length - 1)] as readonly [number, number, number];
  const k = s1 > s0 ? Math.min(1, Math.max(0, (s - s0) / (s1 - s0))) : 0;
  const near = n0 + (n1 - n0) * k;
  return { near, far: Math.min(f0 + (f1 - f0) * k, near + MOST_WIDE) };
}

/**
 * The water's level at each of a lake's places along the road, from the road's heights there: the
 * lowest road within a window, less a drop, averaged over a window so the surface runs smooth, and
 * always below the road itself.
 */
export function lakeLevels(roadY: readonly number[], step: number): number[] {
  const reach = Math.max(1, Math.round(LOW_WINDOW / step));
  const low = roadY.map((_, i) => Math.min(...roadY.slice(Math.max(0, i - reach), i + reach + 1)));
  const half = Math.max(1, Math.round(AVERAGE_WINDOW / step));
  return roadY.map((y, i) => {
    const w = low.slice(Math.max(0, i - half), i + half + 1);
    const mean = w.reduce((a, b) => a + b, 0) / w.length;
    return Math.min(mean - BELOW_ROAD, y - 3);
  });
}

export interface LakePlan {
  readonly lake: Lake;
  /** The places along the road, lap metres, and the water's level at each. */
  readonly at: readonly number[];
  readonly levels: readonly number[];
}

const plans = new WeakMap<Track, readonly LakePlan[]>();

/** The level of each lake of a track's course, worked out once. */
export function planLakes(track: Track): readonly LakePlan[] {
  const cached = plans.get(track);
  if (cached) return cached;
  const out = (track.course.water ?? []).map((lake) => {
    const n = Math.max(1, Math.ceil((lake.to - lake.from) / STEP));
    const at = Array.from({ length: n + 1 }, (_, i) => Math.min(lake.to, lake.from + i * STEP));
    const levels = lakeLevels(
      at.map((s) => toWorld(track, s, 0).y),
      STEP,
    );
    return { lake, at, levels };
  });
  plans.set(track, out);
  return out;
}

/** The water's level of a planned lake at `s`. */
export function levelAt(p: LakePlan, s: number): number {
  const x = Math.min(p.lake.to, Math.max(p.lake.from, s));
  const i = Math.min(p.at.length - 2, Math.max(0, Math.floor((x - p.lake.from) / STEP)));
  const [a, b] = [p.at[i] as number, p.at[i + 1] as number];
  const k = b > a ? (x - a) / (b - a) : 0;
  return (p.levels[i] as number) + ((p.levels[i + 1] as number) - (p.levels[i] as number)) * k;
}

const sideSign = (lake: Lake): 1 | -1 => (lake.side === 'right' ? 1 : -1);

/**
 * The ground at a place with the lakes cut into it: down the bank to the water level at the near
 * shore, and below it out in the lake; the ground as it was elsewhere. Never lifts low ground.
 * `level(lake, s)` is the water's level.
 */
export function lakeGround(
  lakes: readonly Lake[],
  level: (lake: Lake, s: number) => number,
  s: number,
  lateral: number,
  height: number,
): number {
  let h = height;
  for (const lake of lakes) {
    const span = lakeSpanAt(lake, s);
    if (!span) continue;
    const l = lateral * sideSign(lake);
    const w =
      smoothstep(span.near - BANK, span.near, l) * (1 - smoothstep(span.far, span.far + BANK, l));
    if (w <= 0) continue;
    const target = level(lake, s) - DEPTH * smoothstep(span.near, span.near + BANK, l);
    h += (Math.min(h, target) - h) * w;
  }
  return h;
}

/** Whether a place (`lateral` metres right of the road at `s`) is in a lake, or within `margin` of one. */
export function inLake(
  lakes: readonly Lake[],
  s: number,
  lateral: number,
  margin: number,
): boolean {
  return lakes.some((lake) => {
    const span = lakeSpanAt(lake, s);
    if (!span) return false;
    const l = lateral * sideSign(lake);
    return l >= span.near - margin && l <= span.far + margin;
  });
}

/**
 * One piece of a lake, a 25 m length of its stretch as the ground sees it: the quad from the bank's
 * foot (the near shore less the bank) out past the far shore, its corners where the road puts them
 * (so a bend fans it out exactly as it fans the water). A point's place in the piece is solved from
 * the corners, so the ground is cut where the water is drawn, whichever other road is nearer.
 */
interface Piece {
  readonly plan: LakePlan;
  readonly i: number;
  /** Corners in x, z: near at s0, near at s1, far at s1, far at s0. */
  readonly c: readonly [number, number, number, number, number, number, number, number];
  /** Metres from the road at s0 and at s1: the bank's foot, and past the far shore. */
  readonly d: readonly [number, number, number, number];
}

/** Every piece of every lake of a course, binned on a grid over the ground. */
export interface LakeGrid {
  readonly empty: boolean;
  readonly cells: ReadonlyMap<number, readonly Piece[]>;
}

const CELL = 64;
const cellKey = (i: number, j: number): number => i * 100003 + j;
const grids = new WeakMap<Track, LakeGrid>();

/** The lakes of a track's course as a grid of pieces, worked out once. */
export function lakeFrames(track: Track): LakeGrid {
  const cached = grids.get(track);
  if (cached) return cached;
  const cells = new Map<number, Piece[]>();
  for (const plan of planLakes(track)) {
    const sign = sideSign(plan.lake);
    for (let i = 0; i + 1 < plan.at.length; i++) {
      const [s0, s1] = [plan.at[i] as number, plan.at[i + 1] as number];
      if (s1 <= s0) continue;
      const [a, b] = [lakeSpanAt(plan.lake, s0) as LakeSpan, lakeSpanAt(plan.lake, s1) as LakeSpan];
      const d = [a.near - BANK, b.near - BANK, b.far + BANK, a.far + BANK] as const;
      const at = [
        toWorld(track, s0, sign * d[0]),
        toWorld(track, s1, sign * d[1]),
        toWorld(track, s1, sign * d[2]),
        toWorld(track, s0, sign * d[3]),
      ];
      const piece: Piece = {
        plan,
        i,
        c: [at[0]!.x, at[0]!.z, at[1]!.x, at[1]!.z, at[2]!.x, at[2]!.z, at[3]!.x, at[3]!.z],
        d: [d[0], d[1], d[2], d[3]],
      };
      // The cells the piece covers: the bounds of its four corners.
      const xs = at.map((p) => p.x);
      const zs = at.map((p) => p.z);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      for (let ci = Math.floor(x0 / CELL); ci <= Math.floor(x1 / CELL); ci++) {
        for (let cj = Math.floor(z0 / CELL); cj <= Math.floor(z1 / CELL); cj++) {
          const list = cells.get(cellKey(ci, cj));
          if (list) list.push(piece);
          else cells.set(cellKey(ci, cj), [piece]);
        }
      }
    }
  }
  const grid = { empty: cells.size === 0, cells };
  grids.set(track, grid);
  return grid;
}

/** Where (x, z) lies in a piece, as how far along it (0 to 1) and across it (0 to 1), or null if outside: the inverse of bilinear. */
function inverseBilinear(c: Piece['c'], x: number, z: number): [number, number] | null {
  const [ax, az, bx, bz, cx, cz, dx, dz] = c;
  const [ex, ez, fx, fz] = [bx - ax, bz - az, dx - ax, dz - az];
  const [gx, gz] = [ax - bx + cx - dx, az - bz + cz - dz];
  const [hx, hz] = [x - ax, z - az];
  const cross = (px: number, pz: number, qx: number, qz: number): number => px * qz - pz * qx;
  const k2 = cross(gx, gz, fx, fz);
  const k1 = cross(ex, ez, fx, fz) + cross(hx, hz, gx, gz);
  const k0 = cross(hx, hz, ex, ez);
  const candidates: number[] = [];
  if (Math.abs(k2) < 1e-9) {
    if (Math.abs(k1) > 1e-12) candidates.push(-k0 / k1);
  } else {
    const w = k1 * k1 - 4 * k0 * k2;
    if (w < 0) return null;
    const r = Math.sqrt(w);
    candidates.push((-k1 - r) / (2 * k2), (-k1 + r) / (2 * k2));
  }
  for (const v of candidates) {
    if (v < 0 || v > 1) continue;
    const [px, pz] = [ex + gx * v, ez + gz * v];
    const u = Math.abs(px) > Math.abs(pz) ? (hx - fx * v) / px : (hz - fz * v) / pz;
    if (u >= 0 && u < 1) return [u, v];
  }
  return null;
}

/** The pieces at (x, z) with the point's place in each: lap metres along, metres right of the road. */
function placesAt(
  grid: LakeGrid,
  x: number,
  z: number,
): { piece: Piece; s: number; lateral: number }[] {
  const out: { piece: Piece; s: number; lateral: number }[] = [];
  for (const piece of grid.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
    const uv = inverseBilinear(piece.c, x, z);
    if (!uv) continue;
    const [u, v] = uv;
    const { at } = piece.plan;
    const [s0, s1] = [at[piece.i] as number, at[piece.i + 1] as number];
    const [d0, d1] = [
      piece.d[0] + (piece.d[1] - piece.d[0]) * u,
      piece.d[3] + (piece.d[2] - piece.d[3]) * u,
    ];
    out.push({
      piece,
      s: s0 + (s1 - s0) * u,
      lateral: (d0 + (d1 - d0) * v) * sideSign(piece.plan.lake),
    });
  }
  return out;
}

/** The ground at (x, z) with the lakes cut into it. */
export function lakeGroundAt(grid: LakeGrid, x: number, z: number, height: number): number {
  let h = height;
  for (const { piece, s, lateral } of placesAt(grid, x, z)) {
    h = lakeGround([piece.plan.lake], () => levelAt(piece.plan, s), s, lateral, h);
  }
  return h;
}

/** Whether (x, z) is in a lake or within `margin` of one. */
export function inLakeAt(grid: LakeGrid, x: number, z: number, margin: number): boolean {
  return placesAt(grid, x, z).some(({ piece, s, lateral }) =>
    inLake([piece.plan.lake], s, lateral, margin),
  );
}

/** Trees (and anything with a crown) keep out of the water and the bank's foot: a "keep clear" for the planters. */
export function treeKeepOutLakes(track: Track): Clear {
  const grid = lakeFrames(track);
  if (grid.empty) return () => false;
  return (x, z, crown = 0) => inLakeAt(grid, x, z, crown / 2 + 2);
}

/** The water: one flat surface from the near to the far shore, in pieces along the road, with a lighter band at the near shore. */
export function addLakes(tileOf: (x: number, z: number) => PropBuilder, track: Track): void {
  const up: [number, number, number] = [0, 1, 0];
  for (const p of planLakes(track)) {
    const sign = sideSign(p.lake);
    const point = (s: number, d: number, y: number): [number, number, number] => {
      const c = toWorld(track, s, sign * d);
      return [c.x, y, c.z];
    };
    for (let i = 0; i + 1 < p.at.length; i++) {
      const [s0, s1] = [p.at[i] as number, p.at[i + 1] as number];
      if (s1 <= s0) continue;
      const [a, b] = [lakeSpanAt(p.lake, s0) as LakeSpan, lakeSpanAt(p.lake, s1) as LakeSpan];
      const [y0, y1] = [p.levels[i] as number, p.levels[i + 1] as number];
      const far = (sp: LakeSpan): number => sp.far;
      const mid = point((s0 + s1) / 2, (a.near + far(a)) / 2, y0);
      const tile = tileOf(mid[0], mid[2]);
      facing(
        tile,
        [
          point(s0, a.near, y0),
          point(s1, b.near, y1),
          point(s1, far(b), y1),
          point(s0, far(a), y0),
        ],
        up,
        PROP.water,
      );
      // The shore band, a little over the water so the two do not fight.
      const band = (sp: LakeSpan): number => Math.min(SHORE_BAND, (far(sp) - sp.near) / 2);
      facing(
        tile,
        [
          point(s0, a.near, y0 + 0.06),
          point(s1, b.near, y1 + 0.06),
          point(s1, b.near + band(b), y1 + 0.06),
          point(s0, a.near + band(a), y0 + 0.06),
        ],
        up,
        SHORE_COLOR,
      );
    }
  }
}
