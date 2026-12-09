import { defaultWater } from './defaultLook';
import { toWorld } from '../track/query';
import type { Lake } from '../track/course';
import type { Track } from '../track/types';
import { hash2, smoothstep } from './noise';
import type { PropBuilder } from './props/propKit';
import { PROP } from './props/propPalette';
import type { Clear } from './treePlan';
import { facing } from './waterways';
import { PACIFIC } from './pescaderoLook';

/*
 * Reservoirs beside the road: a flat water surface below the road, the ground cut down to meet it,
 * a lighter band at the shore. The course says where (`course.water`: a stretch, a side, the near and
 * far shore at places along it); this turns that into a level, a ground and a mesh. Nothing here
 * is in a race, and a course with no water has none of it.
 */

/** Farthest the ground is cut for a lake from the road: the lake's own width, and a margin round it. */
export const LAKE_REACH = 700;
/** The water lies this far below the lowest road near it, metres. */
const BELOW_ROAD = 4;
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
/** The road's height is averaged over this far each way for the level, metres. */
const AVERAGE_WINDOW = 100;
const ABOVE_MOST = 2.5;
const BELOW_MOST = 8;
/** The cut fades in over this much of each end of the stretch, metres. */
const END_FADE = 150;
const SHORE_COLOR = 0x8dbcb4;

/** Where the near shore stands from the road (centerline), the scenery's range: close enough to see from the saddle. */
export const NEAR_RANGE: readonly [number, number] = [24, 60];
/** The least width of the water, and the most the real widths are stretched to, metres. */
const WIDTH_RANGE: readonly [number, number] = [250, 400];
/** The rows at each end over which the lake narrows to a point, so the shore curves back into the hill. */
const TAPER_ROWS = 5;
/** The road's own shoulder: the ground starts to fall from here, metres from the centerline. */
const SHOULDER = 5;

/**
 * A lake's survey shore turned into scenery. The map's distances are real metres, and the game's lap
 * is several times shorter than the real one, so they would put the water far behind the roadside
 * hills. The shape is kept (where the shore comes close, where it swings away) but laid into a game
 * range: near shore 24 to 60 m from the road, never less than 250 m wide, and narrowing to a point at
 * each end.
 */
export function sceneryLake(lake: Lake): Lake {
  const nears = lake.shore.map((r) => r[1]);
  const widths = lake.shore.map((r) => r[2] - r[1]);
  const [n0, n1] = [Math.min(...nears), Math.max(...nears)];
  const [w0, w1] = [Math.min(...widths), Math.max(...widths)];
  const ratio = (v: number, a: number, b: number): number => (b > a ? (v - a) / (b - a) : 0.5);
  const last = lake.shore.length - 1;
  const shore = lake.shore.map(([at, near, far], i) => {
    const nearGame = NEAR_RANGE[0] + (NEAR_RANGE[1] - NEAR_RANGE[0]) * ratio(near, n0, n1);
    const wide = WIDTH_RANGE[0] + (WIDTH_RANGE[1] - WIDTH_RANGE[0]) * ratio(far - near, w0, w1);
    const k = Math.min(1, (Math.min(i, last - i) + 0.3) / TAPER_ROWS);
    const width = Math.max(8, wide * smoothstep(0, 1, k));
    return [at, Math.round(nearGame), Math.round(nearGame + width)] as const;
  });
  return { ...lake, shore };
}

/** 0 to 1, fast at first and flattening out: the bank falls away from the road and runs level into the shore. */
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const unit = (v: number, a: number, b: number): number =>
  Math.min(1, Math.max(0, (v - a) / (b - a)));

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
 * The water's level at each of a lake's places along the road: the road's height there averaged over a
 * window, less a drop, so the surface runs smooth beside a climbing road and stays a few metres below it
 * (never less than 2.5 m or more than 8 m).
 */
export function lakeLevels(roadY: readonly number[], step: number): number[] {
  const half = Math.max(1, Math.round(AVERAGE_WINDOW / step));
  return roadY.map((y, i) => {
    const w = roadY.slice(Math.max(0, i - half), i + half + 1);
    const mean = w.reduce((a, b) => a + b, 0) / w.length;
    return Math.min(y - ABOVE_MOST, Math.max(y - BELOW_MOST, mean - BELOW_ROAD));
  });
}

export interface LakePlan {
  readonly lake: Lake;
  /** The places along the road, lap metres, and the water's level at each. */
  readonly at: readonly number[];
  readonly levels: readonly number[];
  /** The road's height at each place. */
  readonly road: readonly number[];
}

const plans = new WeakMap<Track, readonly LakePlan[]>();

/** The level of each lake of a track's course, worked out once. */
export function planLakes(track: Track): readonly LakePlan[] {
  const cached = plans.get(track);
  if (cached) return cached;
  const water = track.course.water?.length
    ? track.course.water.map(sceneryLake)
    : defaultWater(track.course);
  if (track.course.id === 'pescadero') water.push(PACIFIC);
  const out = water.map((lake) => {
    const n = Math.max(1, Math.ceil((lake.to - lake.from) / STEP));
    const at = Array.from({ length: n + 1 }, (_, i) => Math.min(lake.to, lake.from + i * STEP));
    const road = at.map((s) => toWorld(track, s, 0).y);
    const levels =
      lake.id === 'pacific' ? road.map(() => Math.min(...road) - 12) : lakeLevels(road, STEP);
    return { lake, at, levels, road };
  });
  plans.set(track, out);
  return out;
}

/** The water's level of a planned lake at `s`. */
export function levelAt(p: LakePlan, s: number): number {
  return along(p, p.levels, s);
}

/** The road's height beside a planned lake at `s`. */
export function roadAt(p: LakePlan, s: number): number {
  return along(p, p.road, s);
}

function along(p: LakePlan, values: readonly number[], s: number): number {
  const x = Math.min(p.lake.to, Math.max(p.lake.from, s));
  const i = Math.min(p.at.length - 2, Math.max(0, Math.floor((x - p.lake.from) / STEP)));
  const [a, b] = [p.at[i] as number, p.at[i + 1] as number];
  const k = b > a ? (x - a) / (b - a) : 0;
  return (values[i] as number) + ((values[i + 1] as number) - (values[i] as number)) * k;
}

const sideSign = (lake: Lake): 1 | -1 => (lake.side === 'right' ? 1 : -1);

/**
 * The ground at a place with the lakes cut into it: from the road's shoulder it falls steadily to
 * the water level at the near shore (whatever the hills would put there), and below it out in the
 * lake; past the far shore it rises back to the hills. Never lifts low ground, and the cut fades in
 * over the ends of the stretch. `level(lake, s)` is the water's level, `road(lake, s)` the road's.
 */
export function lakeGround(
  lakes: readonly Lake[],
  level: (lake: Lake, s: number) => number,
  s: number,
  lateral: number,
  height: number,
  road: (lake: Lake, s: number) => number = (lake, at) => level(lake, at) + BELOW_ROAD,
): number {
  let h = height;
  for (const lake of lakes) {
    const span = lakeSpanAt(lake, s);
    if (!span) continue;
    const l = lateral * sideSign(lake);
    const ends = smoothstep(0, END_FADE, Math.min(s - lake.from, lake.to - s));
    const w =
      smoothstep(SHOULDER - 3, SHOULDER, l) *
      (1 - smoothstep(span.far, span.far + 2 * BANK, l)) *
      ends;
    if (w <= 0) continue;
    const water = level(lake, s);
    const target =
      l < span.near
        ? water + (road(lake, s) - 0.3 - water) * (1 - easeOut(unit(l, SHOULDER, span.near)))
        : water - DEPTH * smoothstep(span.near, span.near + BANK, l);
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
/** Rounding room at a piece's edges, so a point on the seam between two is in one of them. */
const EDGE = 1e-6;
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
      const d = [0, 0, b.far + 2 * BANK, a.far + 2 * BANK] as const;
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
    if (v < -EDGE || v > 1 + EDGE) continue;
    const [px, pz] = [ex + gx * v, ez + gz * v];
    const u = Math.abs(px) > Math.abs(pz) ? (hx - fx * v) / px : (hz - fz * v) / pz;
    if (u >= -EDGE && u <= 1 + EDGE)
      return [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))];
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
    h = lakeGround(
      [piece.plan.lake],
      () => levelAt(piece.plan, s),
      s,
      lateral,
      h,
      () => roadAt(piece.plan, s),
    );
  }
  return h;
}

/** Whether (x, z) is in a lake or within `margin` of one. */
export function inLakeAt(grid: LakeGrid, x: number, z: number, margin: number): boolean {
  return placesAt(grid, x, z).some(({ piece, s, lateral }) =>
    inLake([piece.plan.lake], s, lateral, margin),
  );
}

/** Whether (x, z) is on the slope between the road's shoulder and a lake's near shore. */
export function inShoreAt(grid: LakeGrid, x: number, z: number): boolean {
  return placesAt(grid, x, z).some(({ piece, s, lateral }) => {
    const span = lakeSpanAt(piece.plan.lake, s);
    const l = lateral * sideSign(piece.plan.lake);
    return span !== null && l > SHOULDER - 2 && l < span.near;
  });
}

/** Trees (and anything with a crown) keep out of the water and the bank's foot: a "keep clear" for the planters. */
export function treeKeepOutLakes(track: Track): Clear {
  const grid = lakeFrames(track);
  if (grid.empty) return () => false;
  // The ground between the road and the shore is open to the water: a few oaks, not a wall.
  return (x, z, crown = 0) =>
    inLakeAt(grid, x, z, crown / 2 + 2) ||
    (hash2(Math.round(x), Math.round(z), 71) < 0.9 && inShoreAt(grid, x, z));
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
        p.lake.id === 'pacific' ? 0x447f91 : PROP.water,
      );
      // The shore band, a little over the water so the two do not fight.
      const band = (sp: LakeSpan): number =>
        Math.min(p.lake.id === 'pacific' ? 3 : SHORE_BAND, (far(sp) - sp.near) / 2);
      facing(
        tile,
        [
          point(s0, a.near, y0 + 0.06),
          point(s1, b.near, y1 + 0.06),
          point(s1, b.near + band(b), y1 + 0.06),
          point(s0, a.near + band(a), y0 + 0.06),
        ],
        up,
        p.lake.id === 'pacific' ? 0xe0ede3 : SHORE_COLOR,
      );
      if (p.lake.id === 'pacific') {
        // Two low-cost breakers, broken into staggered crests rather than a solid white beach.
        for (const offset of [12, 28]) {
          if (hash2(i, offset, 91) < 0.22) continue;
          const da = a.near + offset + Math.sin(s0 / 45) * 3;
          const db = b.near + offset + Math.sin(s1 / 45) * 3;
          facing(
            tile,
            [
              point(s0, da, y0 + 0.08),
              point(s1, db, y1 + 0.08),
              point(s1, db + 1.5, y1 + 0.08),
              point(s0, da + 1.5, y0 + 0.08),
            ],
            up,
            0xb9d9d5,
          );
        }
      }
    }
  }
}
