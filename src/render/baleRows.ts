import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { HALF_WIDTH, SHOULDER_DROP } from './roadMesh';
import { PALETTE } from './palette';
import { PROP } from './props/propPalette';
import { beam, slab, type PropBuilder } from './props/propKit';
import { baleSpans, STACK_GAP, STACKS } from './baleSpans';
import { shoulderAt, type SceneryTable, type Side } from './sceneryZones';

/*
 * The rows the rules call hay bales (a solid wall just off the shoulder on the outside of the descent's
 * sweeps) are drawn as a low guardrail the length of the row, and real straw bales (0.5 x 0.5 x 1 m, two
 * high) stacked only where the bend is sharpest.
 */

/** The rail's posts stand this far past the rules' wall (metres from the centerline), so its beam's face is the wall. */
export const RAIL_OFFSET = 0.15;
/** Metres between posts. */
export const POST_GAP = 3.8;
/** A bale is half a metre deep: its stacks stand in front of the rail, their road face at the wall. */
const BALE_DEPTH = 0.5;

export interface RailPost {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly s: number;
}

export interface BaleItem {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly s: number;
}

export interface BaleRow {
  readonly side: Side;
  readonly from: number;
  readonly to: number;
  readonly posts: readonly RailPost[];
  /** The rail's two ends, turned down: from the first post and from the last, each to a point on the ground. */
  readonly ends: readonly [RailPost, RailPost];
  readonly bales: readonly BaleItem[];
}

/** The height of the shoulder's surface `lateral` metres from the centerline: it falls away from the road's edge. */
export function shoulderSurface(
  table: SceneryTable,
  track: Track,
  s: number,
  lateral: number,
): number {
  const road = toWorld(track, s, 0).y;
  const out = shoulderAt(table, s).out;
  return (
    road - (SHOULDER_DROP * Math.max(0, Math.min(lateral, out) - HALF_WIDTH)) / (out - HALF_WIDTH)
  );
}

export { STACKS };

/** The rows, with the rail at the rules' wall (`wall`, metres from the centerline) and the stacks of `baleSpans`. */
export function planBaleRows(track: Track, table: SceneryTable, wall: number): BaleRow[] {
  const spans = baleSpans(track);
  return pieces(track.course, 'bales').map((row, index) => {
    const railAt = wall + RAIL_OFFSET;
    const side = row.side as Side;
    const n = Math.ceil((row.to - row.from) / POST_GAP);
    const posts = Array.from({ length: n + 1 }, (_, i): RailPost => {
      const s = row.from + ((row.to - row.from) * i) / n;
      const p = toWorld(track, s, side * railAt);
      return { x: p.x, y: shoulderSurface(table, track, s, railAt), z: p.z, s };
    });
    const centre = spans[index]!.centre;
    const bales: BaleItem[] = [];
    for (let k = 0; k < STACKS; k++) {
      const s = centre + (k - (STACKS - 1) / 2) * STACK_GAP;
      const baleAt = wall - BALE_DEPTH / 2;
      const p = toWorld(track, s, side * baleAt);
      const y = shoulderSurface(table, track, s, baleAt);
      // Two high: the upper bale is set half a bale along, as stacked bales are.
      for (const [lift, shift] of [
        [0.25, 0],
        [0.75, 0.5],
      ] as const) {
        const q = toWorld(track, s + shift, side * baleAt);
        bales.push({ x: q.x, y: y + lift, z: q.z, yaw: -p.heading + Math.PI / 2, s });
      }
    }
    // Each end turns down to the ground over 2.4 m, a little outward, as a rail's terminal does.
    const endOf = (s: number, away: 1 | -1): RailPost => {
      const e = s + away * 2.4;
      const p = toWorld(track, e, side * (railAt + 0.4));
      return { x: p.x, y: shoulderSurface(table, track, e, railAt + 0.4), z: p.z, s: e };
    };
    return {
      side,
      from: row.from,
      to: row.to,
      posts,
      ends: [endOf(row.from, -1), endOf(row.to, 1)],
      bales,
    };
  });
}

/** The rail and the bales of every row, into the tile each piece falls in. */
export function addBaleRows(
  tileOf: (x: number, z: number) => PropBuilder,
  rows: readonly BaleRow[],
): void {
  for (const row of rows) {
    row.posts.forEach((p, i) => {
      const b = tileOf(p.x, p.z);
      slab(
        b,
        [p.x - 0.07, p.y, p.z - 0.07],
        [p.x + 0.07, p.y + 0.8, p.z + 0.07],
        PROP.steelDark,
        true,
      );
      const q = row.posts[i + 1];
      if (q)
        beam(b, [p.x, p.y + 0.62, p.z], [q.x, q.y + 0.62, q.z], 0.08, 0.3, PROP.galvanized, true);
    });
    // The turned-down ends: the beam from the end post's height down to the ground.
    [
      [row.posts[0]!, row.ends[0]],
      [row.posts.at(-1)!, row.ends[1]],
    ].forEach(([post, end]) => {
      const b = tileOf(end!.x, end!.z);
      beam(
        b,
        [post!.x, post!.y + 0.62, post!.z],
        [end!.x, end!.y + 0.08, end!.z],
        0.08,
        0.3,
        PROP.galvanized,
        true,
      );
      slab(
        b,
        [end!.x - 0.07, end!.y, end!.z - 0.07],
        [end!.x + 0.07, end!.y + 0.2, end!.z + 0.07],
        PROP.steelDark,
        true,
      );
    });
    for (const bale of row.bales) {
      tileOf(bale.x, bale.z).box([bale.x, bale.y, bale.z], [1, 0.5, 0.5], PALETTE.hay, bale.yaw);
    }
  }
}
