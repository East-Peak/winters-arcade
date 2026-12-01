import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { Vec3 } from './meshBuilder';
import { smoothstep } from './noise';
import { TERRAIN_CELL } from './terrainMesh';
import { creekMeander } from './treePlan';
import { PROP } from './props/propPalette';
import type { PropBuilder } from './props/propKit';
import { roadsideRuns, roadsideSlots, type SceneryTable, type Side } from './sceneryZones';
import type { TerrainField } from './terrainField';

/*
 * Water. A creek is a path that follows the road and crosses it under each bridge it meets; it
 * sits in a shallow bed cut into the ground and starts and ends under a bridge. A canal is one
 * lined channel straight across the road, under its bridge, with a culvert or a dam at each end.
 */

/** Metres either side of a bridge over which the creek comes in to cross the road. */
const APPROACH = 45;

/** A creek: from the bridge it comes out from under to the bridge it goes under, switching sides at each bridge between. */
export interface Creek {
  readonly from: number;
  readonly to: number;
  /** The laps of the bridges it crosses under, the two ends included. */
  readonly crossings: readonly number[];
  /** Offset from the road's centerline (negative left) of the creek's middle at lap distance `s`. */
  lateralAt(s: number): number;
}

/** The laps of every bridge of the course's zones, in order. */
export function bridgeLaps(table: SceneryTable): number[] {
  const out: number[] = [];
  for (const zone of table.zones) {
    for (const id of ['bridge', 'narrow-bridge']) {
      for (const slot of roadsideSlots(zone, id)) out.push(slot.s);
    }
  }
  return out.sort((a, b) => a - b);
}

/** The creeks a table asks for: each `creek-bed` set runs between the bridges of its span. */
export function planCreeks(table: SceneryTable): Creek[] {
  const bridges = bridgeLaps(table);
  const seen = new Set<string>();
  const out: Creek[] = [];
  for (const zone of table.zones) {
    for (const run of roadsideRuns(zone, 'creek-bed')) {
      const [from, to] = run.set.span ?? [run.from, run.to];
      const key = `${from}|${to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const crossings = [from, ...bridges.filter((b) => b > from + 1 && b < to - 1), to];
      const base = run.set.lateral;
      const first: Side = run.side;
      out.push({
        from,
        to,
        crossings,
        lateralAt: (s) => {
          let k = 0;
          while (k < crossings.length - 2 && s > (crossings[k + 1] as number)) k++;
          const [a, b] = [crossings[k] as number, crossings[k + 1] as number];
          const envelope = Math.min(smoothstep(0, APPROACH, s - a), smoothstep(0, APPROACH, b - s));
          const side = (k % 2 === 0 ? first : -first) as Side;
          return side * Math.max(0, base + creekMeander(s)) * envelope;
        },
      });
    }
  }
  return out;
}

/** The depth of a creek's bed below the ground, its flat bottom's half-width, and where the bank ends. */
export const CREEK_DEPTH = 1.5;
const BED_FLAT = 2.2;
const BED_BANK = 7;

/**
 * How deep the ground is cut for the creeks at a point `lateral` metres right of the road at lap
 * distance `s`: nothing outside a creek's length, a shallow bed with sloped banks within it.
 */
export function creekCut(creeks: readonly Creek[], s: number, lateral: number): number {
  let cut = 0;
  for (const creek of creeks) {
    if (s < creek.from || s > creek.to) continue;
    const across = Math.abs(lateral - creek.lateralAt(s));
    if (across >= BED_BANK) continue;
    // The road's own bed stays as it is: the bed comes up to it under a bridge.
    const clear = smoothstep(4, 8, Math.abs(lateral));
    cut = Math.max(cut, CREEK_DEPTH * (1 - smoothstep(BED_FLAT, BED_BANK, across)) * clear);
  }
  return cut;
}

/** One piece of water as a chain of points, and what each end meets. */
export interface WaterChain {
  readonly kind: 'creek' | 'canal';
  readonly points: readonly { readonly x: number; readonly z: number; readonly s: number }[];
  /** What its two ends run into: under a bridge, into a culvert, against a dam. */
  readonly ends: readonly [End, End];
}
export type End = 'bridge' | 'culvert' | 'dam';

/**
 * The highest the drawn ground can be at a point: the terrain is built on a grid of `TERRAIN_CELL`
 * metres, so a bed a few metres wide is smoothed away between its vertices. The highest of the
 * four corners of the cell holds every triangle of it.
 */
function groundTop(field: TerrainField, x: number, z: number): number {
  const { minX, minZ } = field.bounds;
  const [i, j] = [Math.floor((x - minX) / TERRAIN_CELL), Math.floor((z - minZ) / TERRAIN_CELL)];
  let top = -Infinity;
  for (const [a, b] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    top = Math.max(
      top,
      field.heightAt(minX + (i + a) * TERRAIN_CELL, minZ + (j + b) * TERRAIN_CELL),
    );
  }
  return Math.max(top, field.heightAt(x, z));
}

/** A creek as a ribbon of cross-sections 4 m apart: a dark shallow bed with a thread of water, each piece joined to the next. */
export function addCreek(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  track: Track,
  creek: Creek,
): void {
  const cross = (s: number, half: number, up: number): [Vec3, Vec3] => {
    const c = creek.lateralAt(s);
    const [l, r] = [toWorld(track, s, c - half), toWorld(track, s, c + half)];
    return [
      [l.x, groundTop(field, l.x, l.z) + up, l.z],
      [r.x, groundTop(field, r.x, r.z) + up, r.z],
    ];
  };
  const n = Math.ceil((creek.to - creek.from) / 4);
  for (let i = 0; i < n; i++) {
    const [s0, s1] = [
      creek.from + ((creek.to - creek.from) * i) / n,
      creek.from + ((creek.to - creek.from) * (i + 1)) / n,
    ];
    const mid = toWorld(track, (s0 + s1) / 2, creek.lateralAt((s0 + s1) / 2));
    const tile = tileOf(mid.x, mid.z);
    for (const [half, up, color] of [
      [3.2, 0.1, 0x5a6446],
      [1.4, 0.16, 0x5b8c92],
    ] as const) {
      const [a0, a1] = cross(s0, half, up);
      const [b0, b1] = cross(s1, half, up);
      facing(tile, [a0, a1, b1, b0], [0, 1, 0], color);
    }
  }
}

/** The creek's chain, for tests and for anything that needs to know where the water is. */
export function creekChain(track: Track, creek: Creek): WaterChain {
  const n = Math.ceil((creek.to - creek.from) / 4);
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const s = creek.from + ((creek.to - creek.from) * i) / n;
    const p = toWorld(track, s, creek.lateralAt(s));
    return { x: p.x, z: p.z, s };
  });
  return { kind: 'creek', points, ends: ['bridge', 'bridge'] };
}

// ---------------------------------------------------------------- the canal

/** A canal's lined section: the water's half-width at the bottom, the bank's at the top, the lining's height. */
const BOTTOM = 2;
const TOP = 6.5;
const LINING = 0.55;
/** Half-width of the strip of ground cut level with the canal's top, and where that fades out. */
export const CANAL_FLAT = 20;
export const CANAL_FADE = 32;

/** A canal across the road at lap `s`: how far it runs each way, what each end is. */
export interface Canal {
  readonly s: number;
  /** Metres to the left end and to the right end of the channel from the road's centerline. */
  readonly left: number;
  readonly right: number;
  readonly leftEnd: Exclude<End, 'bridge'>;
  readonly rightEnd: Exclude<End, 'bridge'>;
}

/** A dam's pool reaches this far from its weir toward the channel, metres. */
export const POOL = 14;

/** The canals a table asks for: each `canal` slot runs to its set's `reach` each way, to a dam on the side that has one. */
export function planCanals(table: SceneryTable): Canal[] {
  const out: Canal[] = [];
  for (const zone of table.zones) {
    const dams = roadsideSlots(zone, 'diversion-dam');
    for (const slot of roadsideSlots(zone, 'canal').filter((p) => p.side > 0)) {
      const dam = dams.find((d) => Math.abs(d.s - slot.s) < 10);
      out.push({
        s: slot.s,
        left: dam ? Math.abs(dam.lateral) - POOL : 110,
        right: 110,
        leftEnd: dam ? 'dam' : 'culvert',
        rightEnd: 'culvert',
      });
    }
  }
  return out;
}

/** The level of a canal's lining top at the road: level with the road's own surface, less a hand. */
export function canalTop(track: Track, s: number): number {
  return toWorld(track, s, 0).y - 0.3;
}

/** The level of a canal's water at lap `s`. */
export function canalWater(track: Track, s: number): number {
  return canalTop(track, s) - LINING + 0.3;
}

/** The axis of a canal: a point `d` metres right of the road's centerline (negative left) at its lap. */
export function canalAt(track: Track, canal: Canal, d: number): { x: number; z: number } {
  const p = toWorld(track, canal.s, d);
  return { x: p.x, z: p.z };
}

/**
 * How much of the ground a canal takes: the metres to cut it to the lining's top level within
 * `CANAL_FLAT` of its axis, fading out by `CANAL_FADE`. Zero away from it. Returns the level to
 * cut to and the weight (0 to 1) of the cut.
 */
export function canalCut(
  track: Track,
  canals: readonly Canal[],
  s: number,
  lateral: number,
): { level: number; weight: number } | null {
  for (const canal of canals) {
    // Distance along the road from the canal's axis, and out along the canal from the road.
    const along = Math.abs(s - canal.s);
    if (along > CANAL_FADE + 2) continue;
    // The cut runs on past a dam's pool to the weir and a little below it, so the dam stands on the ground.
    const reachLeft = canal.leftEnd === 'dam' ? canal.left + POOL + 14 : canal.left + 6;
    if (lateral < -reachLeft || lateral > canal.right + 6) continue;
    // The road's own bed is left as it is: the channel passes under it.
    const weight =
      (1 - smoothstep(CANAL_FLAT, CANAL_FADE, along)) * smoothstep(7, 11, Math.abs(lateral));
    // Cut a hand below the channel's bed, so the drawn ground is never above its water.
    return { level: canalTop(track, canal.s) - LINING - 0.25, weight };
  }
  return null;
}

/** The canal's chain: from its left end through the road to its right end, 8 m apart. */
export function canalChain(track: Track, canal: Canal): WaterChain {
  const n = Math.ceil((canal.left + canal.right) / 8);
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const d = -canal.left + ((canal.left + canal.right) * i) / n;
    const p = canalAt(track, canal, d);
    return { ...p, s: canal.s };
  });
  return { kind: 'canal', points, ends: [canal.leftEnd, canal.rightEnd] };
}

/** A quad whose front faces the way `hint` points, whichever way round the corners came. */
function facing(
  tile: PropBuilder,
  q: readonly [Vec3, Vec3, Vec3, Vec3],
  hint: Vec3,
  color: number,
): void {
  const [a, b, c, d] = q;
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] >= 0) tile.quad(a, b, c, d, color);
  else tile.quad(d, c, b, a, color);
}

/**
 * The canal's lining and water: a trapezoid channel across the road in 8 m pieces, its top level
 * with the road (the ground is cut to meet it), the lining running down to the ground where that is
 * lower; at a culvert end a wall closes it with a dark mouth, at a dam end the dam's weir does.
 */
export function addCanal(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  track: Track,
  canal: Canal,
): void {
  const top = canalTop(track, canal.s);
  const base = top - LINING;
  const road = toWorld(track, canal.s, 0);
  // Along the road (the channel's width) and out along the channel (to the road's right).
  const along: Vec3 = [Math.sin(road.heading), 0, -Math.cos(road.heading)];
  const out: Vec3 = [Math.cos(road.heading), 0, Math.sin(road.heading)];
  const at = (d: number, across: number, y: number): Vec3 => {
    const c = toWorld(track, canal.s + across, d);
    return [c.x, y, c.z];
  };
  const foot = (d: number, across: number): number => {
    const c = toWorld(track, canal.s + across, d);
    return Math.min(base, field.heightAt(c.x, c.z) - 0.3);
  };
  const length = canal.left + canal.right;
  const n = Math.ceil(length / 8);
  for (let i = 0; i < n; i++) {
    const [d0, d1] = [-canal.left + (length * i) / n, -canal.left + (length * (i + 1)) / n];
    const mid = at((d0 + d1) / 2, 0, top);
    const tile = tileOf(mid[0], mid[2]);
    for (const side of [-1, 1] as const) {
      // The lining: the slope from the water's edge up to the top (facing up and in).
      const inward: Vec3 = [-along[0] * side * 0.6, 1, -along[2] * side * 0.6];
      facing(
        tile,
        [
          at(d0, side * BOTTOM, base),
          at(d1, side * BOTTOM, base),
          at(d1, side * TOP, top),
          at(d0, side * TOP, top),
        ],
        inward,
        PROP.concrete,
      );
      // Where the ground is lower than the lining's foot, the outer wall runs down to it.
      const [f0, f1] = [foot(d0, side * TOP), foot(d1, side * TOP)];
      if (f0 < base - 0.05 || f1 < base - 0.05) {
        facing(
          tile,
          [
            at(d0, side * TOP, f0),
            at(d1, side * TOP, f1),
            at(d1, side * TOP, top),
            at(d0, side * TOP, top),
          ],
          [along[0] * side, 0, along[2] * side],
          PROP.concreteDark,
        );
      }
    }
    // The water between the two linings, and the bed under it.
    facing(
      tile,
      [
        at(d0, -BOTTOM, base + 0.3),
        at(d1, -BOTTOM, base + 0.3),
        at(d1, BOTTOM, base + 0.3),
        at(d0, BOTTOM, base + 0.3),
      ],
      [0, 1, 0],
      PROP.water,
    );
    facing(
      tile,
      [at(d0, -BOTTOM, base), at(d1, -BOTTOM, base), at(d1, BOTTOM, base), at(d0, BOTTOM, base)],
      [0, 1, 0],
      PROP.concreteDark,
    );
  }
  // A culvert end: a wall across the channel's mouth with a dark opening the water runs into.
  const close = (d: number, toward: 1 | -1): void => {
    const where = at(d, 0, top);
    const tile = tileOf(where[0], where[2]);
    // Facing back into the channel.
    const hint: Vec3 = [-out[0] * toward, 0, -out[2] * toward];
    facing(
      tile,
      [at(d, -TOP, base - 0.2), at(d, TOP, base - 0.2), at(d, TOP, top), at(d, -TOP, top)],
      hint,
      PROP.concrete,
    );
    const inset = d - toward * 0.02;
    facing(
      tile,
      [
        at(inset, -1.5, base + 0.02),
        at(inset, 1.5, base + 0.02),
        at(inset, 1.5, base + 0.5),
        at(inset, -1.5, base + 0.5),
      ],
      hint,
      PROP.signBlack,
    );
  };
  if (canal.leftEnd === 'culvert') close(-canal.left, -1);
  if (canal.rightEnd === 'culvert') close(canal.right, 1);
}
