import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { hash2 } from './noise';
import { PALETTE } from './palette';
import { BOTTLE_COLORS, bottle, limb, person } from './props/person';
import type { PropBuilder } from './props/propKit';
import { shoulderAt, type SceneryTable } from './sceneryZones';
import type { TerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';

/*
 * A feed zone dressed: three pop-up tents with a table and a cloth each (legs on the ground at all four
 * corners, set back so no canopy overhangs the shoulder), bottles in rows on the tables, a crate and a
 * cooler by each, handlers in the round style at the edge of the lane with the near arm stretched out
 * to the road holding a bottle, and a few discarded bottles on the dirt past the zone.
 */

/** Where things stand, metres past the shoulder's edge. */
const HANDLER_OUT = 1.5;
const TABLE_OUT = 2.5;
const TENT_OUT = 4.6;
/** A tent's canopy is a square pyramid this far from its middle to an edge. */
export const CANOPY_HALF = 1.9;
const LEG_HALF = 1.6;
const CANOPY_HEIGHT = 2.4;

export interface Leg {
  readonly x: number;
  readonly z: number;
  readonly ground: number;
  readonly top: number;
}

export interface Tent {
  readonly s: number;
  readonly lateral: number;
  readonly color: number;
  readonly legs: readonly Leg[];
  readonly top: number;
  readonly yaw: number;
}

export interface Handler {
  readonly s: number;
  readonly lateral: number;
  readonly shirt: number;
  readonly bottle: number;
}

export interface FeedZonePlan {
  readonly handUp: number;
  readonly tents: readonly Tent[];
  readonly handlers: readonly Handler[];
  /** Furniture on the ground: tables (with cloths), crates and coolers, by lap and lateral and what they are. */
  readonly things: readonly {
    readonly kind: 'table' | 'crate' | 'cooler';
    readonly s: number;
    readonly lateral: number;
    readonly color: number;
  }[];
  /** Bottles lying on the dirt past the zone: where, which way, which color. */
  readonly litter: readonly { s: number; lateral: number; yaw: number; color: number }[];
}

/** A plastic crate's color. */
const CRATE = 0x9a7b4f;

const TENT_COLORS = [PALETTE.tentRed, PALETTE.tentWhite, PALETTE.tentBlue] as const;
/** Along the road from the hand-up: the three tents. */
const TENT_AT = [-34, -6, 24] as const;
const HANDLER_AT = [-24, -9, 6, 21] as const;

export function planFeedZone(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  handUp: number,
): FeedZonePlan {
  const out = (s: number): number => shoulderAt(table, s).out;
  const tents: Tent[] = TENT_AT.map((along, i): Tent => {
    const s = handUp + along;
    const lateral = out(s) + TENT_OUT;
    const yaw = -toWorld(track, s, 0).heading;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    const grounds = corners.map(([a, l]) => {
      const p = toWorld(track, s + a * LEG_HALF, lateral + l * LEG_HALF);
      return { x: p.x, z: p.z, ground: surfaceAt(field, p.x, p.z) };
    });
    // The canopy stands level, 2.4 m over the highest corner; each leg runs from its own ground to it.
    const top = Math.max(...grounds.map((g) => g.ground)) + CANOPY_HEIGHT;
    return {
      s,
      lateral,
      color: TENT_COLORS[i] as number,
      legs: grounds.map((g) => ({ ...g, top })),
      top,
      yaw,
    };
  });
  const things: FeedZonePlan['things'][number][] = [];
  for (const tent of tents) {
    things.push({ kind: 'table', s: tent.s, lateral: out(tent.s) + TABLE_OUT, color: tent.color });
    things.push({
      kind: 'crate',
      s: tent.s + 1.6,
      lateral: out(tent.s) + TABLE_OUT + 0.2,
      color: CRATE,
    });
    things.push({
      kind: 'cooler',
      s: tent.s - 1.7,
      lateral: out(tent.s) + TABLE_OUT + 0.3,
      color: 0x2f6fb5,
    });
  }
  const handlers = HANDLER_AT.map((along, i): Handler => ({
    s: handUp + along,
    lateral: out(handUp + along) + HANDLER_OUT,
    shirt: [0, 2, 4, 1][i]!,
    bottle: i,
  }));
  const litter = Array.from({ length: 7 }, (_, i) => {
    const s = handUp + 50 + i * 14 + hash2(i, 1, 91) * 8;
    return {
      s,
      lateral: out(s) + 0.8 + hash2(i, 2, 91) * 3.5,
      yaw: hash2(i, 3, 91) * Math.PI * 2,
      color: BOTTLE_COLORS[i % BOTTLE_COLORS.length] as number,
    };
  });
  return { handUp, tents, handlers, things, litter };
}

/** A bottle lying on the ground, along `yaw`. */
function lying(b: PropBuilder, x: number, y: number, z: number, yaw: number, color: number): void {
  const [dx, dz] = [Math.cos(yaw), Math.sin(yaw)];
  limb(b, [x, y + 0.034, z], [x + dx * 0.12, y + 0.034, z + dz * 0.12], 0.034, 0.034, color, 5);
  limb(
    b,
    [x + dx * 0.12, y + 0.034, z + dz * 0.12],
    [x + dx * 0.18, y + 0.03, z + dz * 0.18],
    0.034,
    0.015,
    0x2a2d30,
    5,
  );
}

/** The furniture and the tents (everything but the people), into the tile of each piece. */
export function addFurniture(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  track: Track,
  plan: FeedZonePlan,
): void {
  for (const tent of plan.tents) {
    const centre = toWorld(track, tent.s, tent.lateral);
    const b = tileOf(centre.x, centre.z);
    for (const leg of tent.legs) {
      const height = leg.top - leg.ground;
      b.box([leg.x, leg.ground + height / 2, leg.z], [0.12, height, 0.12], PALETTE.post);
    }
    b.cone(
      [centre.x, tent.top, centre.z],
      CANOPY_HALF * Math.SQRT2,
      0,
      1.3,
      4,
      tent.color,
      tent.yaw + Math.PI / 4,
    );
  }
  for (const thing of plan.things) {
    const p = toWorld(track, thing.s, thing.lateral);
    const y = surfaceAt(field, p.x, p.z);
    const yaw = -toWorld(track, thing.s, 0).heading;
    const b = tileOf(p.x, p.z);
    if (thing.kind === 'table') {
      // Along the road 2.2 m, a cloth to the ground and a top, a row of bottles standing on it.
      b.box([p.x, y + 0.38, p.z], [2.2, 0.76, 0.9], thing.color, yaw);
      b.box([p.x, y + 0.775, p.z], [2.3, 0.04, 1.0], PALETTE.tentWhite, yaw);
      for (let k = 0; k < 8; k++) {
        const q = toWorld(
          track,
          thing.s - 0.95 + k * 0.27,
          thing.lateral + (k % 2 === 0 ? 0.18 : -0.18),
        );
        bottle(b, [q.x, y + 0.795, q.z], BOTTLE_COLORS[k % BOTTLE_COLORS.length] as number);
      }
    } else if (thing.kind === 'crate') {
      b.box([p.x, y + 0.14, p.z], [0.6, 0.28, 0.4], thing.color, yaw);
      for (let k = 0; k < 4; k++) {
        const q = toWorld(
          track,
          thing.s - 0.18 + (k % 2) * 0.34,
          thing.lateral + (k < 2 ? 0.1 : -0.1),
        );
        bottle(b, [q.x, y + 0.28, q.z], BOTTLE_COLORS[k % BOTTLE_COLORS.length] as number);
      }
    } else {
      // An open cooler: a tub with its lid propped open behind it.
      b.box([p.x, y + 0.25, p.z], [0.9, 0.5, 0.55], thing.color, yaw);
      b.box([p.x, y + 0.52, p.z], [0.86, 0.04, 0.5], PALETTE.tentWhite, yaw);
    }
  }
  for (const l of plan.litter) {
    const p = toWorld(track, l.s, l.lateral);
    lying(tileOf(p.x, p.z), p.x, surfaceAt(field, p.x, p.z), p.z, l.yaw, l.color);
  }
}

/** The handlers, facing up the road toward the riders, the near arm stretched out to the road with a bottle. */
export function addHandlers(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  track: Track,
  plan: FeedZonePlan,
): void {
  for (const h of plan.handlers) {
    const p = toWorld(track, h.s, h.lateral);
    const tile = tileOf(p.x, p.z);
    // Facing back along the road (yaw -heading): the left arm (x < 0) is the one toward the road.
    tile.at([p.x, surfaceAt(field, p.x, p.z), p.z], -p.heading, () =>
      person(tile, 'offering', h.shirt, { bottle: h.bottle }),
    );
  }
}
