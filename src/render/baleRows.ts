import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { HALF_WIDTH, SHOULDER_DROP } from './roadMesh';
import { PALETTE } from './palette';
import { PROP } from './props/propPalette';
import { beam, slab, type PropBuilder } from './props/propKit';
import { findBends } from './roadside';
import { shoulderAt, type SceneryTable, type Side } from './sceneryZones';

/*
 * The rows the rules call hay bales (a solid wall just off the shoulder on the outside of the descent's
 * sweeps) are drawn as a low guardrail the length of the row, and real straw bales (0.5 x 0.5 x 1 m, two
 * high) stacked only where the bend is sharpest.
 */

/** Where the rail's posts stand, metres from the road's centerline; the wall the rules draw is at 4.2. */
export const RAIL_LATERAL = 4.6;
/** Metres between posts. */
export const POST_GAP = 3.8;
/** Bale stacks at the sharpest corner of a row, and how far apart they stand along the road. */
export const STACKS = 7;
const STACK_GAP = 1.1;
/** The bales stand just beyond the rail. */
const BALE_LATERAL = 5.5;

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

export function planBaleRows(track: Track, table: SceneryTable): BaleRow[] {
  return pieces(track.course, 'bales').map((row) => {
    const side = row.side as Side;
    const n = Math.ceil((row.to - row.from) / POST_GAP);
    const posts = Array.from({ length: n + 1 }, (_, i): RailPost => {
      const s = row.from + ((row.to - row.from) * i) / n;
      const p = toWorld(track, s, side * RAIL_LATERAL);
      return { x: p.x, y: shoulderSurface(table, track, s, RAIL_LATERAL), z: p.z, s };
    });
    const [bend] = findBends(track, row.from, row.to, 1, 50);
    const centre = bend?.peak ?? (row.from + row.to) / 2;
    const bales: BaleItem[] = [];
    for (let k = 0; k < STACKS; k++) {
      const s = centre + (k - (STACKS - 1) / 2) * STACK_GAP;
      const p = toWorld(track, s, side * BALE_LATERAL);
      const y = shoulderSurface(table, track, s, BALE_LATERAL);
      // Two high: the upper bale is set half a bale along, as stacked bales are.
      for (const [lift, shift] of [
        [0.25, 0],
        [0.75, 0.5],
      ] as const) {
        const q = toWorld(track, s + shift, side * BALE_LATERAL);
        bales.push({ x: q.x, y: y + lift, z: q.z, yaw: -p.heading + Math.PI / 2, s });
      }
    }
    return { side, from: row.from, to: row.to, posts, bales };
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
    for (const bale of row.bales) {
      tileOf(bale.x, bale.z).box([bale.x, bale.y, bale.z], [1, 0.5, 0.5], PALETTE.hay, bale.yaw);
    }
  }
}
