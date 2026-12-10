import { edgeAt, setbackAt } from './widthPlacement';
import { toWorld } from '../track/query';
import { ASPHALT_EDGE } from './armMesh';
import { shoulderSurface } from './baleRows';
import type { Track } from '../track/types';
import { hash2 } from './noise';
import { PALETTE } from './palette';
import { BOTTLE_COLORS, limb, offeringReach, person, placeSeed } from './props/person';
import { barrelLump, coolerLump, crateLump, tableLump, tentLump, TENT } from './props/feedKit';
import { reachingHand } from './props/motionKit';
import { PERSON_SCALE, physiqueOf } from './personBody';
import type { Lump } from './lump';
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

/**
 * Where things stand, metres from the road's centerline: the hand-up is at the lane, so the handlers
 * stand on the shoulder, each as far out as his body needs for the bottle hand to reach the asphalt edge (the people
 * are the riders' size), the tables just behind them and the tents' front legs 3.3 m from the edge. (The rules' collision is untouched; this people-and-furniture
 * rule is their own, not the roadside props' keep-off-the-shoulder rule.)
 */
export const HANDLER_GAP = 0.05;
/** The things are drawn at the riders' scale (a table at a rider's person's hip, a tent over a rider-sized person). */
const S = PERSON_SCALE;
export const TABLE_AT = ASPHALT_EDGE + 2.95;
export const TENT_FRONT_LEGS_AT = ASPHALT_EDGE + 3.45;
/** A handler's middle: out far enough that the reaching hand stops `HANDLER_GAP` short of the asphalt edge. */
const handlerAt = (shirt: number): number => ASPHALT_EDGE + HANDLER_GAP + offeringReach(shirt);
/** A tent's canopy is a square pyramid this far from its middle to an edge. */
export const CANOPY_HALF = (TENT.half + TENT.overhang) * S;
export const TENT_LEG_HALF = TENT.half * S;
const LEG_HALF = TENT_LEG_HALF;
const CANOPY_HEIGHT = TENT.rail * S;
/** The table's half-depth across the road, cloth and all. */
export const TABLE_HALF_DEPTH = (0.46 + 0.06) * S;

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
  readonly seed: number;
  readonly s: number;
  readonly lateral: number;
  readonly shirt: number;
  readonly bottle: number;
  readonly y: number;
}

export interface FeedZonePlan {
  readonly handUp: number;
  readonly tents: readonly Tent[];
  readonly handlers: readonly Handler[];
  /** Furniture on the ground: tables (with cloths), crates and coolers, by lap and lateral and what they are. */
  readonly things: readonly {
    readonly kind: 'table' | 'crate' | 'cooler' | 'barrel';
    readonly s: number;
    readonly lateral: number;
    readonly color: number;
    /** The ground it stands on: the drawn surface, or the shoulder's slope where it stands on the shoulder. */
    readonly y: number;
  }[];
  /** Bottles lying on the dirt past the zone: where, which way, which color. */
  readonly litter: readonly { s: number; lateral: number; yaw: number; color: number; y: number }[];
}

/** A plastic crate's color. */
const CRATE = 0x9a7b4f;

const TENT_COLORS = [PALETTE.tentRed, PALETTE.tentWhite, PALETTE.tentBlue] as const;
/** Along the road from the hand-up: the three tents. */
const TENT_AT = [-34, -6, 24] as const;
/** Handlers 8 m apart through the hand-up window. */
const HANDLER_ALONG = [-12, -4, 4, 12] as const;

export function planFeedZone(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  handUp: number,
): FeedZonePlan {
  const out = (s: number): number => shoulderAt(table, s).out;
  // The ground as drawn, and the shoulder's own slope where the feet stand on the shoulder.
  const groundAt = (x: number, z: number, s: number, lateral: number): number =>
    Math.max(
      surfaceAt(field, x, z),
      shoulderSurface(table, track, s, lateral - (edgeAt(track, s, 1) - ASPHALT_EDGE)),
    );
  const tents: Tent[] = TENT_AT.map((along, i): Tent => {
    const s = handUp + along;
    const lateral = setbackAt(track, s, TENT_FRONT_LEGS_AT + LEG_HALF);
    const yaw = -toWorld(track, s, 0).heading;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    const grounds = corners.map(([a, l]) => {
      const p = toWorld(track, s + a * LEG_HALF, lateral + l * LEG_HALF);
      return {
        x: p.x,
        z: p.z,
        ground: groundAt(p.x, p.z, s + a * LEG_HALF, lateral + l * LEG_HALF),
      };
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
  const where = (s: number, lateral: number): number => {
    const p = toWorld(track, s, lateral);
    return groundAt(p.x, p.z, s, lateral);
  };
  const thing = (
    kind: 'table' | 'crate' | 'cooler' | 'barrel',
    s: number,
    lateral: number,
    color: number,
  ): FeedZonePlan['things'][number] => {
    lateral = setbackAt(track, s, lateral);
    return { kind, s, lateral, color, y: where(s, lateral) };
  };
  const things: FeedZonePlan['things'][number][] = [];
  for (const tent of tents) {
    things.push(thing('table', tent.s, TABLE_AT, tent.color));
    // Beside the table, past its ends and inside the tent's legs; a barrel beyond the tent's corner.
    things.push(thing('crate', tent.s + 3.0, TABLE_AT, CRATE));
    things.push(thing('cooler', tent.s - 3.1, TABLE_AT, 0x2f6fb5));
    things.push(thing('barrel', tent.s + 5.0, TABLE_AT, 0x3f5f46));
  }
  const handlers = HANDLER_ALONG.map((along, i): Handler => {
    const shirt = [0, 2, 4, 1][i]!;
    const s = handUp + along;
    const original = toWorld(track, s, handlerAt(shirt));
    const seed = placeSeed(original.x, original.z);
    const { physique, height } = physiqueOf(seed);
    const lateral =
      edgeAt(track, s, 1) + HANDLER_GAP - reachingHand(shirt, physique).z * S * height;
    return { s, lateral, shirt, bottle: i, seed, y: where(s, lateral) };
  });
  const litter = Array.from({ length: 7 }, (_, i) => {
    const s = handUp + 50 + i * 14 + hash2(i, 1, 91) * 8;
    const lateral = setbackAt(track, s, out(s) + 0.8 + hash2(i, 2, 91) * 3.5);
    return {
      s,
      lateral,
      yaw: hash2(i, 3, 91) * Math.PI * 2,
      color: BOTTLE_COLORS[i % BOTTLE_COLORS.length] as number,
      y: where(s, lateral),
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
  const colors = BOTTLE_COLORS;
  for (const tent of plan.tents) {
    const centre = toWorld(track, tent.s, tent.lateral);
    const b = tileOf(centre.x, centre.z);
    // The tent stands level on its highest corner; each leg runs down to its own ground.
    const base = tent.top - CANOPY_HEIGHT;
    const drops = tent.legs.map((leg) => (base - leg.ground) / S);
    b.at([centre.x, base, centre.z], tent.yaw, () => {
      b.tag = 'feed';
      b.placeObject(
        () => tentLump(tent.color, drops, true).build(),
        S,
        () => tentLump(tent.color, drops, false).build(),
      );
    });
  }
  for (const thing of plan.things) {
    const p = toWorld(track, thing.s, thing.lateral);
    const yaw = -toWorld(track, thing.s, 0).heading;
    const b = tileOf(p.x, p.z);
    const place = (near: () => Lump, far: () => Lump): void => {
      b.at([p.x, thing.y, p.z], yaw, () => {
        b.tag = 'feed';
        b.placeObject(
          () => near().build(),
          S,
          () => far().build(),
        );
      });
    };
    if (thing.kind === 'table') {
      place(
        () => tableLump(thing.color, colors, true),
        () => tableLump(thing.color, colors, false),
      );
    } else if (thing.kind === 'crate') {
      place(
        () => crateLump(thing.color, colors, true),
        () => crateLump(thing.color, colors, false),
      );
    } else if (thing.kind === 'cooler') {
      place(
        () => coolerLump(thing.color, true),
        () => coolerLump(thing.color, false),
      );
    } else {
      place(
        () => barrelLump(true),
        () => barrelLump(false),
      );
    }
  }
  for (const l of plan.litter) {
    const p = toWorld(track, l.s, l.lateral);
    lying(tileOf(p.x, p.z), p.x, l.y, p.z, l.yaw, l.color);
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
    // Facing the road (the frame's +z toward the lane): the bottle arm reaches out to it.
    tile.at([p.x, h.y, p.z], -p.heading - Math.PI / 2, () =>
      person(tile, 'offering', h.shirt, { bottle: h.bottle, reacts: 'reach', seed: h.seed }),
    );
  }
}
