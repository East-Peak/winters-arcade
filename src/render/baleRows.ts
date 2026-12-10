import { setbackAt } from './widthPlacement';
import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { guardPiece, guardPost } from './lineMesh';
import type { PropBuilder } from './props/propKit';
import { lazyPair } from './props/lazyPair';
import { baleLump } from './props/roadKit';
import { BALE_DEPTH, BALE_LENGTH, baleSpans, COURSE_SHIFT, STACK_GAP, STACKS } from './baleSpans';
import type { SceneryTable, Side } from './sceneryZones';

/*
 * The rows the rules call hay bales (a solid wall just off the shoulder on the outside of the descent's
 * sweeps) are drawn as a low guardrail the length of the row, and real straw bales (0.5 x 0.5 x 1 m, two
 * high) stacked only where the bend is sharpest.
 */

/** The rail's posts stand this far past the rules' wall (metres from the centerline), so its beam's face is the wall. */
export const RAIL_OFFSET = 0.15;
/** Metres between posts. */
export const POST_GAP = 3.8;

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
  /** The lap distance of this bale's own middle (the upper course is set along). */
  readonly along: number;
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

export { shoulderSurface } from './roadMesh';
import { shoulderSurface } from './roadMesh';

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
      const p = toWorld(track, s, setbackAt(track, s, side * railAt));
      return { x: p.x, y: shoulderSurface(table, track, s, railAt), z: p.z, s };
    });
    const centre = spans[index]!.centre;
    const bales: BaleItem[] = [];
    for (let k = 0; k < STACKS; k++) {
      const s = centre + (k - (STACKS - 1) / 2) * STACK_GAP;
      const baleAt = wall - BALE_DEPTH / 2;
      const p = toWorld(track, s, setbackAt(track, s, side * baleAt));
      const y = shoulderSurface(table, track, s, baleAt);
      // Two high: the upper bale is set half a bale along, as stacked bales are.
      for (const [lift, shift] of [
        [0.25, 0],
        [0.75, COURSE_SHIFT / BALE_LENGTH],
      ] as const) {
        const q = toWorld(
          track,
          s + shift * BALE_LENGTH,
          setbackAt(track, s + shift * BALE_LENGTH, side * baleAt),
        );
        bales.push({
          x: q.x,
          y: y + lift * BALE_LENGTH,
          z: q.z,
          yaw: -p.heading + Math.PI / 2,
          s,
          along: s + shift * BALE_LENGTH,
        });
      }
    }
    // Each end turns down to the ground over 2.4 m, a little outward, as a rail's terminal does.
    const endOf = (s: number, away: 1 | -1): RailPost => {
      const e = s + away * 2.4;
      const p = toWorld(track, e, setbackAt(track, e, side * (railAt + 0.4)));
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
      guardPost(b, p);
      const q = row.posts[i + 1];
      if (q) guardPiece(tileOf((p.x + q.x) / 2, (p.z + q.z) / 2), p, q, row.side, i);
    });
    // The turned-down ends: the beam from the end post's height down to the ground.
    [
      [row.posts[0]!, row.ends[0]],
      [row.posts.at(-1)!, row.ends[1]],
    ].forEach(([post, end], i) => {
      guardPiece(tileOf(end!.x, end!.z), post!, end!, row.side, i + 1);
    });
    // The bales: rounded corners and twine, a near model and a cheap one (a figure each).
    // Three tones of straw, so a row is not one color.
    const tones = [0, 1, 2].map((t) => lazyPair(`bale${t}`, (isNear) => baleLump(isNear, t)));
    for (const [i, bale] of row.bales.entries()) {
      const { near, far } = tones[(i * 7 + Math.floor(bale.along)) % 3]!;
      const tile = tileOf(bale.x, bale.z);
      tile.at([bale.x, bale.y, bale.z], bale.yaw, () => {
        tile.tag = 'bales';
        tile.placeObject(near, BALE_LENGTH, far);
      });
    }
  }
}
