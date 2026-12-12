import { HILL_TOWN_SIZES } from './props/hillTownSizes';
import { planNevadaCity } from './nevadaCity';
import { seatLot } from './lotPad';
import { planFinishCrowd } from './finishCrowd';
import { setbackAt } from './widthPlacement';
import type { PlacementLedger } from './placementLedger';
import { dressingFor } from './courseDressing';
import { planFrontage } from './frontagePlan';
import { planDedication } from './dedication';
import { sidewalkOuter, planUrban } from './urbanPlan';
import { urbanStyle, urbanCorners, registeredLook } from './defaultLook';
import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { hash2 } from './noise';
import { planHighway, type HighwayPlan } from './bank';
import {
  roadsideRuns,
  roadsideSlots,
  shoulderAt,
  type SceneryTable,
  type SceneryZone,
  type RoadsideSlot,
  type Side,
} from './sceneryZones';
import { leanGap } from './props/person';
import { BARRIER } from './props/streetKit';
import { PERSON_SCALE } from './personBody';
import { PROP } from './props/propPalette';
import { SPECTATOR_POSES } from './props/spectators';
import { buildingSeed } from './props/buildingKit';
import { distanceToRect, furnitureOf, inBlockFrame } from './props/townFurniture';
import type { TerrainField } from './terrainField';
import type { PowerCrossing } from './wires';
import { GRAVEL } from './strips';
import { surfaceAt } from './terrainMesh';
import { planDeadEnd, planJunction, type DeadEnd, type Junction } from './junction';
import { planMouth } from './armMesh';
import { planGuard, planLines, type Line, type LineGap } from './lines';
import { canalWater, planCanals, planCreeks, type Canal, type Creek } from './waterways';

/*
 * Where the props of the library stand. The recipes say which sets a zone has (id, spacing, side,
 * lateral, one-off places); this turns them into placements, as pure functions of the track and
 * the terrain. Nothing here draws.
 */

/** One prop to stand somewhere: its id in the prop library, a foot position, a yaw, and where it is on the road. */
export interface Placement {
  readonly prop: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Turns the prop's front (+z) about +y, the same sense as `MeshBuilder.box`. */
  readonly yaw: number;
  /** Lap distance and signed lateral offset (positive right) of the prop's origin. */
  readonly s: number;
  readonly lateral: number;
  readonly lowDetail?: boolean;
  /** A spectator's shirt, or a fence run's length: a number the builder reads. */
  readonly variant?: number;
  readonly lotPad?: { width: number; depth: number; drop: number };
  readonly building?: {
    width: number;
    depth: number;
    height: number;
    home: boolean;
    facility?: 'parkPond' | 'parkField';
    frontage?: import('../courseSheet/character').FrontageClass;
  };
  /** Urban furniture is planned separately, so the near building must not bake a second set. */
  readonly separateFurniture?: boolean;
}

/** A disc of ground the trees keep out of. */
export interface Footprint {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** A flat strip of gravel on the ground: a farm drive or the apron of a gate. */
export interface Strip {
  /** Lap distance of its middle, and the metres it spans along the road. */
  readonly s: number;
  readonly width: number;
  readonly side: Side;
  /** From and to this lateral offset (metres from the centerline, positive outward). */
  readonly from: number;
  readonly to: number;
  /** Its color (gravel when absent) and how far above the ground it lies, metres. */
  readonly color?: number;
  readonly lift?: number;
  /** For a strip that starts on the road's shoulder: the shoulder's outer edge, so it follows the shoulder's slope. */
  readonly shoulder?: number;
}

/** A ranch entrance: where its gear stands, for the herd to gather round (the herd is placed by `settleRoadside`). */
export interface Ranch {
  readonly s: number;
  readonly side: Side;
  readonly lateral: number;
  readonly n: number;
  readonly tank: Placement | null;
  readonly trough: Placement | null;
}

/** A farm track or ranch drive running out from the road: lap distance of its axis, side, lateral range. */
export interface Drive {
  readonly s: number;
  readonly side: Side;
  readonly from: number;
  readonly to: number;
}

export interface RoadsidePlan {
  readonly ledger?: PlacementLedger;
  readonly placements: readonly Placement[];
  readonly footprints: readonly Footprint[];
  /** The ranches' gear and the farm drives: what the last pass (`settleRoadside`) places herds and the tractor by. */
  readonly ranches: readonly Ranch[];
  readonly drives: readonly Drive[];
  readonly highway: HighwayPlan | null;
  readonly strips: readonly Strip[];
  readonly crossings: readonly PowerCrossing[];
  /** The fences and pole lines: chains of posts along the road. */
  readonly lines: readonly Line[];
  /** The T junctions: a side road straight on at a bend, with its stop sign. */
  readonly junctions: readonly Junction[];
  /** The road straight on at a bend that stops at a barrier. */
  readonly deadEnds: readonly DeadEnd[];
  /** Stretches of the race road whose edge line is left broken, for the roads that join it (side, lap range). */
  readonly roadGaps: readonly { readonly side: Side; readonly from: number; readonly to: number }[];
  /** The creeks and canals: water that runs from bridge to bridge, drawn as chains. */
  readonly creeks: readonly Creek[];
  readonly canals: readonly Canal[];
}

/** One bend of the road: where it is tightest, where it starts and ends, and which way it turns. */
export interface Bend {
  readonly peak: number;
  readonly start: number;
  readonly end: number;
  /** 1 turns right, -1 left. */
  readonly turn: Side;
  readonly curvature: number;
}

/** Props that stand on the road itself or at its edge, by design; every other prop stays off the shoulder. */
export const ON_ROAD = new Set(['startGantry', 'concreteBridge', 'narrowBridge']);

/** How far a spectator stands from a bench, a planter or a bike rack, metres (a little over the test's 0.8). */
const FURNITURE_CLEAR = 0.9;

const PI = Math.PI;
/** Just over the asphalt's edge (3.5 m from the centerline): where a drive or a side road starts. */
const ROAD_EDGE = 3.9;
/** The packed dirt of a field lot. */
const LOT = 0xb59a6c;
/** The pale sand of a dry creek bed. */
const SAND = 0xd4c397;
/** A dirt farm track. */
const DIRT = 0xa58a62;

/** A side road's dirt track runs this far beyond the shoulder, metres, and fades into the ground over the last stretch. */
export const TRACK_LENGTH = 45;
const TRACK_FADE = 20;
/** The ground's own gold, where a track fades out. */
const TRACK_FADE_TO = 0xd4b36c;

/** The town lot's own ground color (where the pavement fades out). */
const TOWN_LOT = 0xc9bfa6;

/** Two 0xRRGGBB colors blended: `t` 0 is `a`, 1 is `b`. */
function mixColor(a: number, b: number, t: number): number {
  const channel = (shift: number): number =>
    Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/** The lateral range [from, to] cut into bands of 5 m or less, each one a strip that follows the ground. */
function bands(from: number, to: number): [number, number][] {
  const n = Math.max(1, Math.ceil((to - from) / 5));
  const step = (to - from) / n;
  return Array.from({ length: n }, (_, i) => [from + i * step, from + (i + 1) * step]);
}
/** Nothing stands farther than this from the road: the camera cannot see it. */
const MAX_LATERAL = 200;
/** Local +z along the road's direction of travel. */
const yawAlong = (h: number): number => Math.atan2(Math.sin(h), -Math.cos(h));
/** Local +x along the direction of travel (a bank or canal whose long axis is x). */
const yawX = (h: number): number => Math.atan2(Math.cos(h), Math.sin(h));
/** Local +z toward the road from `side` of it: a building's front. */
const yawToRoad = (h: number, side: Side): number =>
  side > 0 ? Math.atan2(-Math.cos(h), -Math.sin(h)) : Math.atan2(Math.cos(h), Math.sin(h));
/** Local +x across the road (a gantry's span, a tower's arms). */
const yawAcross = (h: number): number => -h;
/** Local +z back toward the riders coming up the road: a sign's face. */
const yawToRiders = (h: number): number => yawAlong(h) + PI;

/** Smoothed |curvature| of the road at each sample over a 30 m window. */
function smoothCurvature(track: Track): number[] {
  const k = track.samples.map((p) => Math.abs(p.curvature));
  const half = Math.max(1, Math.round(15 / track.step));
  return k.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(k.length - 1, i + half); j++) {
      sum += k[j] as number;
      n++;
    }
    return sum / n;
  });
}

/**
 * The `count` tightest bends between `from` and `to`, at least `gap` metres apart, none whose peak
 * falls in an `excluded` range. Found from the road's curvature, not from any name.
 */
export function findBends(
  track: Track,
  from: number,
  to: number,
  count: number,
  gap: number,
  excluded: readonly (readonly [number, number])[] = [],
): Bend[] {
  const k = smoothCurvature(track);
  const peaks: { i: number; v: number }[] = [];
  for (let i = 1; i < k.length - 1; i++) {
    const s = (track.samples[i] as { s: number }).s;
    if (s < from || s > to) continue;
    const v = k[i] as number;
    if (v >= (k[i - 1] as number) && v > (k[i + 1] as number) && v > 1 / 400) peaks.push({ i, v });
  }
  peaks.sort((a, b) => b.v - a.v);
  const out: Bend[] = [];
  for (const { i, v } of peaks) {
    const s = (track.samples[i] as { s: number }).s;
    if (excluded.some(([a, b]) => s >= a && s <= b)) continue;
    if (out.some((o) => Math.abs(o.peak - s) < gap)) continue;
    let a = i;
    let e = i;
    while (a > 0 && (k[a - 1] as number) >= v * 0.5) a--;
    while (e < k.length - 1 && (k[e + 1] as number) >= v * 0.5) e++;
    out.push({
      peak: s,
      start: (track.samples[a] as { s: number }).s,
      end: (track.samples[e] as { s: number }).s,
      turn: (track.samples[i] as { curvature: number }).curvature >= 0 ? 1 : -1,
      curvature: v,
    });
    if (out.length === count) break;
  }
  return out.sort((a, b) => a.peak - b.peak);
}

/** Lap ranges where the gameplay's own props stand and these must keep off, per side (0 = both). */
export interface Avoid {
  readonly from: number;
  readonly to: number;
  readonly side: Side | 0;
  /** Closer to the road than this the range applies. */
  readonly within: number;
}

/** What the course itself puts beside the road: feed tents, arches and their crowds, the bale rows. */
export function gameplayAvoid(track: Track, balesLateral: number): Avoid[] {
  const out: Avoid[] = [];
  for (const feed of pieces(track.course, 'feed')) {
    out.push({ from: feed.start - 40, to: feed.end + 40, side: 1, within: 16 });
  }
  for (const kind of ['kom', 'finish', 'prime', 'kite'] as const) {
    for (const p of pieces(track.course, kind)) {
      out.push({ from: p.at - 16, to: p.at + 16, side: 0, within: 12 });
    }
  }
  for (const row of pieces(track.course, 'bales')) {
    out.push({ from: row.from - 6, to: row.to + 6, side: row.side, within: balesLateral + 8 });
  }
  return out;
}

const blocked = (avoid: readonly Avoid[], s: number, side: Side, lateral: number): boolean =>
  avoid.some(
    (a) => s >= a.from && s <= a.to && (a.side === 0 || a.side === side) && lateral < a.within,
  );

interface Ctx {
  readonly track: Track;
  readonly field: TerrainField;
  readonly table: SceneryTable;
  readonly avoid: readonly Avoid[];
  readonly out: Placement[];
  readonly feet: Footprint[];
  readonly strips: Strip[];
  readonly crossings: PowerCrossing[];
}

/** A crowd barrier's length along the road: two panels at the riders' scale, metres. */
const BARRIER_RUN = BARRIER.panel * BARRIER.panels * PERSON_SCALE;

/** Stands `prop` at lap distance `s`, `side * lateral` off the road, unless the game's own props hold the place. */
function put(
  c: Ctx,
  prop: string,
  s: number,
  side: Side,
  lateral: number,
  yaw: (heading: number, side: Side) => number,
  extra: { y?: number; variant?: number; free?: boolean; reach?: number } = {},
): Placement | null {
  lateral = Math.abs(setbackAt(c.track, s, side * lateral));
  const shoulder = shoulderAt(c.table, s).out;
  // A mailbox stands at the shoulder's edge, by its drive: the one prop that does.
  const rideable = ON_ROAD.has(prop) || lateral >= shoulder + (prop === 'mailboxCluster' ? 0.4 : 1);
  if (!rideable || lateral > MAX_LATERAL) return null;
  if (!extra.free && blocked(c.avoid, s, side, lateral)) return null;
  const p = toWorld(c.track, s, side * lateral);
  // On the ground as drawn (the 12 m grid's surface), not the field's own height, which it can stand over or under.
  const ground = ON_ROAD.has(prop) ? p.y : surfaceAt(c.field, p.x, p.z) - 0.05;
  const placement: Placement = {
    prop,
    x: p.x,
    y: extra.y ?? ground,
    z: p.z,
    yaw: yaw(p.heading, side),
    s,
    lateral: side * lateral,
    ...(extra.variant === undefined ? {} : { variant: extra.variant }),
  };
  c.out.push(placement);
  if (extra.reach) c.feet.push({ x: p.x, z: p.z, r: extra.reach });
  return placement;
}

/** Runs of a fence-like prop `length` long along `side`, one every `length` metres, none across a gap. */
function run(
  c: Ctx,
  prop: string,
  length: number,
  from: number,
  to: number,
  side: Side,
  lateral: number,
  gaps: readonly { side: Side; s: number; half: number }[],
  free = false,
): void {
  for (let s = from; s + length <= to; s += length) {
    if (gaps.some((g) => g.side === side && s + length > g.s - g.half && s < g.s + g.half))
      continue;
    // The prop's rail faces +x: on the right that is toward the road; on the left run it backward.
    const start = side > 0 ? s : s + length;
    // A barrier runs straight from its start to its end on the curved line: it turns to the chord, so
    // the next one begins where it ends on a bend too.
    const [p0, p1] = [
      toWorld(c.track, s, setbackAt(c.track, s, side * lateral)),
      toWorld(c.track, s + length, setbackAt(c.track, s + length, side * lateral)),
    ];
    const chord = Math.atan2(p1.x - p0.x, -(p1.z - p0.z));
    const heading = prop === 'crowdBarrier' ? chord : null;
    put(
      c,
      prop,
      start,
      side,
      lateral,
      (h, sd) => {
        const along = yawAlong(heading ?? h);
        return sd > 0 ? along : along + PI;
      },
      { free },
    );
  }
}

const sectionBounds = (zone: SceneryZone, slot: { s: number }): boolean =>
  slot.s >= zone.from && slot.s < zone.to;

/** The recipe set called `id` in `zone`, with its places. */
const slots = (zone: SceneryZone, id: string): RoadsideSlot[] =>
  roadsideSlots(zone, id).filter((p) => sectionBounds(zone, p));

const setOf = (zone: SceneryZone, id: string) => zone.recipe.roadside.find((r) => r.id === id);

/** A crowd behind a barrier on both sides between `from` and `to`. */
function crowd(
  c: Ctx,
  from: number,
  to: number,
  spacing: number,
  barrierAt: number,
  spectatorAt: number,
  seed: number,
): void {
  for (const side of [-1, 1] as const) {
    run(c, 'crowdBarrier', BARRIER_RUN, from, to, side, barrierAt, [], true);
    let n = 0;
    for (let s = from + 1; s < to; s += spacing) {
      const j = hash2(Math.round(s * 10), side, seed);
      const pose = SPECTATOR_POSES[
        Math.floor(hash2(n, side, seed + 1) * SPECTATOR_POSES.length)
      ] as string;
      const variant = Math.floor(hash2(n, side, seed + 4) * 6);
      // A leaning person has his forearms on the barrier: stand him exactly his arm's reach back from it.
      const back =
        pose === 'leaning'
          ? barrierAt + leanGap(variant)
          : spectatorAt + hash2(n, side, seed + 2) * 1.2;
      put(
        c,
        `spectator:${pose}`,
        s + (j - 0.5) * spacing * 0.6,
        side,
        back,
        (h, sd) =>
          yawToRoad(h, sd) + (hash2(n, sd, seed + 3) - 0.5) * (pose === 'leaning' ? 0.1 : 0.6),
        { variant, free: true },
      );
      n++;
    }
  }
}

/** All the placements for a track: every set of every zone, then the bends, bridges, crowds and the rest. */
export function planRoadside(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  balesLateral: number,
  boundsOf: (p: Placement) => { hx: number; hz: number } | null = () => null,
): RoadsidePlan {
  const c: Ctx = {
    track,
    field,
    table,
    avoid: gameplayAvoid(track, balesLateral),
    out: [],
    feet: [],
    strips: [],
    crossings: [],
  };
  let highway: HighwayPlan | null = null;
  const junctions: Junction[] = [];
  const deadEnds: DeadEnd[] = [];
  const roadGaps: { side: Side; from: number; to: number }[] = [];
  const guardStretches: { side: Side; from: number; to: number }[] = [];
  const canals = planCanals(table);
  // The farm tracks and ranch drives (where a tractor may be parked), and the ranches' gear (where a herd gathers).
  const drives: Drive[] = [];
  const ranches: Ranch[] = [];
  const baleRows = pieces(track.course, 'bales');
  const baleRanges = baleRows.map((r) => [r.from, r.to] as const);
  // Homes first: the fences leave gaps at their drives. A home is a house with a shed and a yard oak
  // behind or beside it, a mailbox at the road and a gravel drive between.
  const gaps: LineGap[] = [];
  // The feed tents and soigneurs hold the right side of the road at each feed zone.
  for (const feed of pieces(track.course, 'feed')) {
    gaps.push({
      side: 1,
      s: (feed.start + feed.end) / 2,
      half: (feed.end - feed.start) / 2 + 40,
    });
  }
  let homeNo = 0;
  for (const zone of table.zones) {
    for (const slot of slots(zone, 'home')) {
      const n = homeNo++;
      const { s, side } = slot;
      const back = slot.lateral + hash2(n, 1, 71) * 8;
      put(c, n % 4 === 3 ? 'farmhouse' : 'ruralHouse', s, side, back, yawToRoad, { reach: 14 });
      put(c, 'shed', s + 15, side, back + 8, yawToRoad, { reach: 5 });
      put(c, 'yardTree', s - 11, side, back - 4, yawToRoad, { reach: 8 });
      if (n % 2 === 0) put(c, 'yardTree', s + 9, side, back + 12, yawToRoad, { reach: 8 });
      // Two moments of life: the second farm has a windmill, the first farmhouse a washing line.
      // The windmill stands near the road, its wheel turned to face the riders coming up to it; the washing
      // is on flat ground in the yard of the next farmhouse, near the road.
      if (n === 1) put(c, 'windmill', s + 20, side, 19, yawToRiders, { reach: 6 });
      if (n === 7) put(c, 'laundryLine', s + 6, side, 14, yawToRoad, { reach: 5 });
      // The farmhouse with the oak at the front has a dog in its yard, by the house on the near side of the drive;
      // the first of them also keeps pigs, three, at the side of the house on the far side.
      if (n % 8 === 3) put(c, 'dog', s + 3, side, back - 9, (h, sd) => yawToRoad(h, sd) + 0.6);
      if (n === 3)
        for (const [along, out, turn] of [
          [8.5, -2, 0.4],
          [10.4, -3.4, 2.4],
          [9.2, -5.0, 4.4],
        ] as const)
          put(c, 'pig', s + along, side, back + out, (h, sd) => yawToRoad(h, sd) + turn);
      // The drive runs from the asphalt's edge, over the shoulder, to the house; the mailbox stands
      // at the shoulder's edge beside it.
      const out = shoulderAt(table, s - 4).out;
      put(c, 'mailboxCluster', s - 1, side, out + 0.5, yawToRoad, { free: true });
      for (const [from, to] of bands(ROAD_EDGE, back - 6.2)) {
        c.strips.push({ s: s - 4, width: 3.5, side, from, to, shoulder: out });
      }
      // Every other farm has a dirt track on from its yard, out across the fields.
      if (n % 2 === 0) {
        for (const [from, to] of bands(back + 9, back + 60)) {
          c.strips.push({ s: s - 4, width: 3, side, from, to, color: DIRT });
        }
        drives.push({ s: s - 4, side, from: back + 9, to: back + 60 });
      }
      gaps.push({ side, s: s - 4, half: 5 });
    }
  }

  for (const zone of table.zones) {
    const id = (name: string): RoadsideSlot[] => slots(zone, name);

    // --- single things by their sets
    const simple: [string, string, (h: number, side: Side) => number][] = [
      ['standpipe', 'standpipe', yawToRoad],
      ['pipe-gate', 'pipeGate', yawToRoad],
      ['culvert-headwall', 'culvertHeadwall', yawToRoad],
      ['hay-stack', 'hayStack', yawToRoad],
      ['weathered-barn', 'barn:white', yawToRoad],
      ['barn', 'barn:red', (h, sd) => (sd > 0 ? yawAlong(h) : yawAlong(h) + PI)],
      ['diversion-dam', 'diversionDam', yawToRoad],
      ['vineyard', 'vineyardBlock', yawToRoad],
      ['ranchette', 'farmhouse', yawToRoad],
      ['tank-house', 'tankHouse', yawToRoad],
      ['produce-stand', 'produceStand', yawToRoad],
      ['fruit-stand', 'fruitStand', yawToRoad],
      ['hay-barn', 'hayBarn', yawToRoad],
      ['mailbox-cluster', 'mailboxCluster', yawToRoad],
      ['orchard-tractor', 'tractorWagon', (h, sd) => yawAlong(h) + (sd > 0 ? 0 : PI)],
      ['haul-truck', 'haulingTruck', (h, sd) => yawAlong(h) + (sd > 0 ? 0 : PI)],
      ['highway-sign', 'highwaySign', yawToRiders],
      ['mile-marker', 'mileMarker', yawToRiders],
      ['paddle-post', 'paddlePost', yawToRiders],
      ['county-shield', 'countyShield', yawToRiders],
      ['cattle-crossing', 'cattleCrossing', yawToRiders],
      ['school', 'schoolBuilding', yawToRoad],
      ['wheel-line', 'wheelLine', (h) => yawAlong(h)],
      ['pump-house', 'pumpHouse', yawToRoad],
      ['water-tower', 'waterTower', yawToRoad],
      ['lamp-post', 'lampPost', yawToRoad],
    ];
    for (const [name, prop, yaw] of simple) {
      id(name).forEach((slot) => {
        const reach =
          prop === 'schoolBuilding'
            ? 32
            : prop === 'farmhouse'
              ? 12
              : prop === 'haulingTruck'
                ? 16
                : prop === 'barn:white' || prop === 'barn:red'
                  ? 18
                  : prop === 'diversionDam'
                    ? 24
                    : prop === 'vineyardBlock'
                      ? 22
                      : undefined;
        // A dam stands so its pool is level with the canal's water, which the pool joins.
        const canal =
          prop === 'diversionDam' ? canals.find((q) => Math.abs(q.s - slot.s) < 10) : undefined;
        const extra = canal
          ? { reach: reach ?? 24, y: canalWater(track, canal.s) - 1.25 }
          : reach
            ? { reach }
            : {};
        put(c, prop, slot.s, slot.side, slot.lateral, yaw, extra);
      });
    }

    // A gate opens onto a drive: a gravel apron from the shoulder to just past the gate.
    for (const slot of id('pipe-gate')) {
      const shoulder = shoulderAt(table, slot.s).out;
      for (const [from, to] of bands(ROAD_EDGE, slot.lateral + 3)) {
        c.strips.push({ s: slot.s, width: 3.5, side: slot.side, from, to, shoulder });
      }
      // A dirt farm track leads on from the gate across the field.
      for (const [from, to] of bands(slot.lateral + 3, slot.lateral + 55)) {
        c.strips.push({ s: slot.s, width: 3, side: slot.side, from, to, color: DIRT });
      }
      drives.push({ s: slot.s, side: slot.side, from: slot.lateral + 3, to: slot.lateral + 55 });
    }

    // A hilltop radio mast stands on the uphill side, in a fenced yard, its beacon blinking (moments.ts).
    for (const slot of id('radio-mast')) {
      const [r, l] = [toWorld(track, slot.s, slot.lateral), toWorld(track, slot.s, -slot.lateral)];
      const up: Side = field.heightAt(r.x, r.z) >= field.heightAt(l.x, l.z) ? 1 : -1;
      put(c, 'radioMast', slot.s, up, slot.lateral, yawToRoad, { free: true, reach: 10 });
    }
    // A fruit stand pulls off the road onto a gravel apron.
    for (const slot of id('fruit-stand')) {
      const shoulder = shoulderAt(table, slot.s).out;
      for (const [from, to] of bands(ROAD_EDGE, slot.lateral + 4)) {
        c.strips.push({ s: slot.s, width: 9, side: slot.side, from, to, shoulder });
      }
    }

    // The school's field lot, by the finish: a dirt lot with three rows of parked cars, nose to the road.
    for (const slot of id('field-lot')) {
      const lat = slot.lateral;
      c.strips.push({
        s: slot.s,
        width: 44,
        side: slot.side,
        from: lat - 5,
        to: lat + 21,
        color: LOT,
        lift: 0.05,
      });
      for (let row = 0; row < 3; row++) {
        for (let k = 0; k < 7; k++) {
          if (hash2(row, k, 80) < 0.25) continue;
          put(
            c,
            `parkedCar:${Math.floor(hash2(row, k, 81) * 4)}`,
            slot.s - 18 + k * 6 + (hash2(row, k, 82) - 0.5) * 1.2,
            slot.side,
            lat + row * 8,
            (h, sd) => yawToRoad(h, sd) + (hash2(row, k, 83) - 0.5) * 0.15,
            { free: true },
          );
        }
      }
    }
    // Pop-up tents and portable toilets in a row beside the finish, behind the crowd.
    for (const slot of id('finish-tents')) {
      for (let k = 0; k < 4; k++)
        put(c, `popupTent:${k % 3}`, slot.s + k * 7, slot.side, slot.lateral, yawToRoad, {
          free: true,
          reach: 6,
        });
    }
    for (const slot of id('toilets')) {
      for (let k = 0; k < 5; k++)
        put(c, `portaToilet:${k % 2}`, slot.s + k * 2.7, slot.side, slot.lateral, yawToRoad, {
          free: true,
          reach: 3,
        });
    }
    // Course tape on stakes along both sides, outside the crowd.
    const tape = setOf(zone, 'course-tape');
    if (tape?.span) {
      for (const side of [-1, 1] as const)
        run(c, 'courseTape', 8, tape.span[0], tape.span[1], side, tape.lateral, [], true);
    }

    // A ranch entrance: a double pipe gate in the fence, a cattle guard and a dirt drive behind it, a trough and a
    // stock tank beside the drive, and a herd by the fence, watching the road.
    id('ranch-entrance').forEach((slot, n) => {
      const { s, side, lateral } = slot;
      const shoulder = shoulderAt(table, s).out;
      gaps.push({ side, s, half: 8 });
      for (const k of [-1, 1])
        put(c, 'pipeGate', s + k * 1.85, side, lateral, yawToRoad, { free: true });
      put(c, 'cattleGuard', s, side, lateral + 3.2, yawToRoad, { free: true });
      const trough = put(c, 'waterTrough', s + 9, side, lateral + 7, yawAlong, { free: true });
      const tank = put(c, 'stockTank', s - 11, side, lateral + 14, yawToRoad, { free: true });
      // The dirt drive runs under both gate leaves, as an apron to each.
      for (const k of [-1, 1]) {
        for (const [from, to] of bands(ROAD_EDGE, lateral + 60)) {
          c.strips.push({ s: s + k * 1.85, width: 3.7, side, from, to, shoulder, color: DIRT });
        }
      }
      drives.push({ s, side, from: ROAD_EDGE, to: lateral + 60 });
      // The herd is placed in the last pass, once the rocks have settled (see settle.ts).
      ranches.push({ s, side, lateral, n, tank, trough });
    });

    // --- the start: gantry on the road, town blocks, truss bridge
    for (const slot of id('start-gantry').filter((p) => p.side > 0)) {
      put(c, 'startGantry', slot.s, 1, 0, (h) => yawAcross(h), { free: true });
    }
    id('town-block').forEach((slot, n) => {
      put(
        c,
        n % 2 === 0 ? 'brickStorefront' : 'roundedCornerBlock',
        slot.s,
        slot.side,
        slot.lateral,
        yawToRoad,
        { reach: 14, free: true },
      );
    });
    for (const slot of id('truss-bridge')) {
      put(c, 'trussBridge:3', slot.s, slot.side, slot.lateral, (h) => yawAlong(h), {
        reach: 70,
        free: true,
      });
    }
    const crowdSet = setOf(zone, 'crowd');
    if (crowdSet?.span) {
      crowd(
        c,
        crowdSet.span[0],
        crowdSet.span[1],
        crowdSet.every,
        crowdSet.lateral - 1,
        // Behind the barrier by a leaning arm's reach and a little more (the people are the riders' size).
        crowdSet.lateral + 0.5,
        Math.round(crowdSet.span[0]),
      );
    }

    // The barriers go on past the finish, with no crowd, and stop.
    const taper = setOf(zone, 'barrier-run');
    if (taper?.span) {
      for (const side of [-1, 1] as const) {
        run(
          c,
          'crowdBarrier',
          BARRIER_RUN,
          taper.span[0],
          taper.span[1],
          side,
          taper.lateral,
          [],
          true,
        );
      }
    }

    // --- the interstate and its bridges: the highway lies beside the road, the overpass where it meets the cross road
    const interstate = setOf(zone, 'interstate');
    if (interstate) {
      const over = id('overpass').find((p) => p.side < 0);
      highway = planHighway(track, field, interstate, over?.s ?? 1098);
      if (highway) {
        const o = highway.overpass;
        const probe = field.probe(o.x, o.z);
        const near = track.samples[Math.round(probe.s / track.step)]!;
        c.out.push({
          prop: 'highwayOverpass',
          x: o.x,
          y: surfaceAt(field, o.x, o.z) - 0.05,
          z: o.z,
          yaw: o.yaw,
          s: probe.s,
          lateral:
            (o.x - near.x) * Math.cos(near.heading) + (o.z - near.z) * Math.sin(near.heading),
        });
        c.feet.push({ x: o.x, z: o.z, r: 50 });
        // The cross road runs under the highway from the race road: no fence across its asphalt.
        const mouth = planMouth(track, highway.crossRoad);
        gaps.push({
          side: mouth.gap.side,
          s: (mouth.gap.from + mouth.gap.to) / 2,
          half: (mouth.gap.to - mouth.gap.from) / 2 + 6,
        });
        roadGaps.push(mouth.gap);
        highway.points.forEach((p, i) => {
          if (i % 2 === 0) c.feet.push({ x: p.x, z: p.z, r: 28 });
        });
      }
    }
    // A transmission line over the road: a tower far out on each side, the wires drawn between them.
    for (const slot of id('power-crossing').filter((p) => p.side > 0)) {
      const crossing = { s: slot.s, right: 79, left: 153 };
      put(c, 'latticeTower', slot.s, 1, crossing.right, yawX, { free: true, reach: 12 });
      put(c, 'latticeTower', slot.s, -1, crossing.left, yawX, { free: true, reach: 12 });
      c.crossings.push(crossing);
    }
    // Unpaved side roads leave the shoulder as short stubs of pale gravel.
    for (const slot of id('side-road')) {
      gaps.push({ side: slot.side, s: slot.s, half: 5 });
      const out = shoulderAt(table, slot.s).out;
      // A dirt track 3.5 m wide from the shoulder, 45 m on, its last 20 m fading into the ground.
      for (const [from, to] of bands(ROAD_EDGE, out + TRACK_LENGTH)) {
        const fade = Math.max(
          0,
          Math.min(1, (from - (out + TRACK_LENGTH - TRACK_FADE)) / TRACK_FADE),
        );
        c.strips.push({
          s: slot.s,
          width: 3.5,
          side: slot.side,
          from,
          to,
          shoulder: out,
          ...(fade > 0 ? { color: mixColor(GRAVEL, TRACK_FADE_TO, fade) } : {}),
        });
      }
    }
    // The town's paved apron under the blocks and out to the barriers, fading to dirt past the last block.
    for (const [id, color] of [
      ['apron', PROP.concrete],
      ['apron-fade', 0xc9bd9e],
    ] as const) {
      // The fade runs from the pavement's own color to the town lot's ground, a piece at a time.
      const piecesFade = (run: { from: number; to: number }, s: number): number =>
        id === 'apron-fade' ? (s - run.from) / (run.to - run.from) : 0;
      for (const run of roadsideRuns(zone, id)) {
        const pieces = Math.ceil((run.to - run.from) / 12.5);
        const width = (run.to - run.from) / pieces;
        for (let k = 0; k < pieces; k++) {
          const s = run.from + (k + 0.5) * width;
          for (const side of [-1, 1] as const) {
            // In bands of 5 m or less across, so each follows the ground it lies on.
            const from = shoulderAt(table, s).out + 0.3;
            const bands = Math.ceil((run.set.lateral - from) / 5);
            const step = (run.set.lateral - from) / bands;
            for (let b = 0; b < bands; b++) {
              c.strips.push({
                s,
                width,
                side,
                from: from + b * step,
                to: from + (b + 1) * step,
                color:
                  id === 'apron-fade'
                    ? mixColor(PROP.concrete, TOWN_LOT, piecesFade(run, s))
                    : color,
                lift: 0.1,
              });
            }
          }
        }
      }
    }
    // --- the dead end: the road straight on where the race road turns away, closed by a barrier
    const dead = setOf(zone, 'dead-end');
    for (const at of dead?.at ?? []) {
      if (at < zone.from || at >= zone.to) continue;
      const end = planDeadEnd(track, at, shoulderAt(table, at).out);
      deadEnds.push(end);
      const probe = field.probe(end.barrier.x, end.barrier.z);
      const near = track.samples[Math.round(probe.s / track.step)]!;
      c.out.push({
        prop: 'roadClosedBarrier',
        variant: end.barrier.width,
        x: end.barrier.x,
        y: surfaceAt(field, end.barrier.x, end.barrier.z) - 0.05,
        z: end.barrier.z,
        yaw: end.barrier.yaw,
        s: probe.s,
        lateral:
          (end.barrier.x - near.x) * Math.cos(near.heading) +
          (end.barrier.z - near.z) * Math.sin(near.heading),
      });
      // No trees on the dead end.
      const length = Math.hypot(end.road.bx - end.road.ax, end.road.bz - end.road.az);
      for (let t = end.mouth.start; t < length; t += 14) {
        c.feet.push({ x: end.road.ax + end.road.dx * t, z: end.road.az + end.road.dz * t, r: 9 });
      }
      const mid = (end.mouth.gap.from + end.mouth.gap.to) / 2;
      gaps.push({
        side: end.mouth.gap.side,
        s: mid,
        half: (end.mouth.gap.to - end.mouth.gap.from) / 2 + 6,
      });
      roadGaps.push(end.mouth.gap);
    }
    // --- the T at a bend: the side road straight on with its stop sign, and the arrow before the turn
    const stop = setOf(zone, 'stop-sign');
    if (stop) {
      const anchor = stop.at?.[0];
      const [bend] =
        anchor === undefined
          ? findBends(track, zone.from, zone.to + 200, 1, 50)
          : findBends(track, anchor - 10, anchor + 250, 1, 50);
      const at = anchor ?? (bend ? bend.start - 25 : null);
      if (bend && at !== null && at >= zone.from && at < zone.to) {
        const out = shoulderAt(table, bend.start).out;
        const junction = planJunction(track, bend.start, bend.turn, out);
        junctions.push(junction);
        c.out.push({
          prop: 'stopSign',
          x: junction.sign.x,
          y: surfaceAt(field, junction.sign.x, junction.sign.z) - 0.05,
          z: junction.sign.z,
          yaw: junction.sign.yaw,
          s: junction.mouthS,
          lateral: junction.side * (out + 6),
        });
        // The fence on that side stops for the side road, and the road's edge line is left broken across it.
        const gapMid = (junction.mouth.gap.from + junction.mouth.gap.to) / 2;
        gaps.push({
          side: junction.side,
          s: gapMid,
          half: (junction.mouth.gap.to - junction.mouth.gap.from) / 2 + 6,
        });
        roadGaps.push(junction.mouth.gap);
        const ahead = findBends(track, at, at + 200, 1, 50)[0];
        const variant = (ahead?.turn ?? -1) < 0 ? 'arrowLeft' : 'arrowRight';
        put(c, `diamondSign:${variant}`, at - 40, 1, stop.lateral, yawToRiders);
      }
    }

    // --- bends: curve signs, chevrons, guardrail, cuts and outcrops
    const bends = (n: number, gap: number): Bend[] =>
      findBends(track, zone.from, zone.to, n, gap, baleRanges);
    const curveSet = setOf(zone, 'curve-sign');
    if (curveSet) {
      for (const bend of bends(curveSet.count ?? 3, 150)) {
        const outside: Side = bend.turn > 0 ? -1 : 1;
        put(
          c,
          `diamondSign:${bend.turn > 0 ? 'curveRight' : 'curveLeft'}`,
          bend.start - 55,
          outside,
          curveSet.lateral,
          yawToRiders,
        );
      }
    }
    // A curve warning with its advisory speed plate, ahead of the bend, on its outside.
    const advisory = setOf(zone, 'advisory-curve');
    if (advisory) {
      for (const bend of bends(advisory.count ?? 1, 220)) {
        const outside: Side = bend.turn > 0 ? -1 : 1;
        put(
          c,
          `curveAdvisory:${bend.turn > 0 ? 'right' : 'left'}`,
          bend.start - 70,
          outside,
          advisory.lateral,
          yawToRiders,
        );
      }
    }
    const guard = setOf(zone, 'guardrail');
    if (guard) {
      for (const bend of bends(guard.count ?? 3, 200)) {
        const outside: Side = bend.turn > 0 ? -1 : 1;
        guardStretches.push({
          side: outside,
          from: bend.start - 8,
          to: Math.max(bend.end + 8, bend.start + 40),
        });
        const chev = setOf(zone, 'chevron-board');
        if (chev) {
          for (let k = 0; k < 4; k++) {
            const s = bend.start + ((bend.end - bend.start) * (k + 0.5)) / 4;
            put(c, 'chevronBoard', s, outside, chev.lateral + 1.5, yawToRiders);
          }
        }
      }
    }
    const outcrops = setOf(zone, 'rock-outcrop');
    if (outcrops) {
      slots(zone, 'rock-outcrop')
        .filter((p) => p.side > 0)
        .forEach((slot, n) => {
          const r = toWorld(track, slot.s, 30);
          const l = toWorld(track, slot.s, -30);
          const up: Side = field.heightAt(r.x, r.z) >= field.heightAt(l.x, l.z) ? 1 : -1;
          put(
            c,
            `rockOutcrop:${n % 3}`,
            slot.s,
            up,
            outcrops.lateral + hash2(n, 3, 72) * 14,
            (h, sd) => yawToRoad(h, sd) + hash2(n, 4, 72) - 0.5,
            { reach: 5 },
          );
        });
    }
    // Boulders in clusters on the hillside, mostly on the uphill side.
    const boulders = setOf(zone, 'boulder-cluster');
    if (boulders) {
      slots(zone, 'boulder-cluster').forEach((slot, n) => {
        put(
          c,
          `boulderCluster:${n % 3}`,
          slot.s + (hash2(n, 5, 78) - 0.5) * 20,
          slot.side,
          slot.lateral + hash2(n, 6, 78) * 16,
          (h, sd) => yawToRoad(h, sd) + hash2(n, 7, 78) * PI,
          { reach: 5 },
        );
      });
    }
    // A dry wash: a sandy creek bed running under the road through a culvert, headwalls on both banks, a few
    // stones in the bed, the bed winding off across the hillside.
    id('dry-wash')
      .filter((p) => p.side > 0)
      .forEach((slot, n) => {
        const out = shoulderAt(table, slot.s).out;
        for (const side of [-1, 1] as const) {
          put(c, 'culvertHeadwall', slot.s, side, out + 1.6, yawToRoad, { free: true });
          for (const [from, to] of bands(out + 1.5, out + 70)) {
            c.strips.push({
              s: slot.s + side * Math.sin(from / 9) * 2.5,
              width: 5 + hash2(n, side, 79) * 2,
              side,
              from,
              to,
              color: SAND,
              lift: 0.06,
            });
          }
          put(c, `boulderCluster:${(n + side + 2) % 3}`, slot.s + 9, side, out + 12, yawToRoad, {
            free: true,
          });
        }
      });
    for (const slot of id('vulture')) {
      const n = Math.round(slot.s);
      const base = toWorld(track, slot.s, slot.side * slot.lateral);
      c.out.push({
        prop: 'vulture',
        x: base.x,
        y: base.y + 40 + hash2(n, 5, 73) * 20,
        z: base.z,
        yaw: hash2(n, 6, 73) * PI * 2,
        s: slot.s,
        lateral: slot.side * slot.lateral,
      });
    }

    // --- bridges and the canal
    // Small bridges over drains and the creek, and the one-lane bridge with its warning diamond.
    for (const slot of id('bridge')) {
      gaps.push({ side: 0, s: slot.s, half: 10 });
      put(c, 'concreteBridge', slot.s, 1, 0, (h) => yawAlong(h), { free: true });
    }
    for (const slot of id('narrow-bridge')) {
      gaps.push({ side: 0, s: slot.s, half: 10 });
      put(c, 'narrowBridge', slot.s, 1, 0, (h) => yawAlong(h), { free: true });
      put(c, 'diamondSign:narrowBridge', slot.s - 75, 1, slot.lateral, yawToRiders);
    }
    for (const slot of id('canal').filter((p) => p.side > 0)) {
      // The channel itself is drawn from `canals`; the road crosses it on a bridge.
      gaps.push({ side: 0, s: slot.s, half: 12 });
      put(c, 'concreteBridge', slot.s, 1, 0, (h) => yawAlong(h), { free: true });
    }
    id('sheep-flock')
      .filter((p) => p.side > 0)
      .forEach((slot) => {
        for (let k = 0; k < 7; k++) {
          put(
            c,
            'sheep',
            slot.s + (hash2(k, 7, 74) - 0.5) * 36,
            1,
            slot.lateral + hash2(k, 8, 74) * 18,
            (h) => yawAlong(h) + hash2(k, 9, 74) * PI * 2,
            { free: true },
          );
        }
      });
  }

  const lines = [
    ...planLines(track, field, table, gaps),
    // A bend's guardrail never starts where a bale row's rail ends: it keeps 35 m clear of the row, so the
    // row's rail is the only rail there (not a second run angling off).
    ...planGuard(
      track,
      field,
      table,
      [
        ...gaps,
        ...baleRows.map((r) => ({
          side: r.side,
          s: (r.from + r.to) / 2,
          half: (r.to - r.from) / 2 + 35,
        })),
      ],
      guardStretches,
    ),
  ];
  // The crowd keeps clear of the town blocks' benches, planters and bike racks (a spectator never stands in one).
  const blocks = c.out.filter((p) => furnitureOf(p.prop, buildingSeed(p.s)).length > 0);
  if (blocks.length > 0) {
    const kept = c.out.filter(
      (p) =>
        !p.prop.startsWith('spectator:') ||
        blocks.every((block) => {
          const [x, z] = inBlockFrame(block.x, block.z, block.yaw, p.x, p.z);
          return furnitureOf(block.prop, buildingSeed(block.s)).every(
            (r) => distanceToRect(x, z, r) >= FURNITURE_CLEAR,
          );
        }),
    );
    c.out.splice(0, c.out.length, ...kept);
  }
  // A small race crew, derived only in render code. Keep the entire arm/flag sweep
  // beyond the asphalt, and use the outside of the three strongest real corners.
  const crew = (role: string, s: number, side: Side, along = false): void => {
    const keepOut = c.avoid.filter(
      (a) => s >= a.from && s <= a.to && (a.side === 0 || a.side === side),
    );
    put(
      c,
      `official:${role}`,
      s,
      side,
      Math.max(6.5, shoulderAt(table, s).out + 3, ...keepOut.map((a) => a.within + 3)),
      along ? yawAlong : yawToRoad,
      { free: true, reach: 1.5 },
    );
  };
  for (const finish of pieces(track.course, 'finish')) {
    crew('judge', finish.at, -1);
    crew('referee', finish.at - 12, -1, true);
  }
  for (const feed of pieces(track.course, 'feed')) crew('marshal', feed.start, -1);
  const finishCrowd = registeredLook(track.course.id)?.crowd;
  if (finishCrowd && track.course.loop && track.course.id !== 'nevada-city') {
    c.out.push(
      ...planFinishCrowd(track, finishCrowd, c.avoid).map((p) => ({
        ...p,
        y: surfaceAt(field, p.x, p.z) - 0.05,
      })),
    );
    for (const corner of urbanCorners(track.course.id))
      crew('marshal', corner.gameM, corner.turnDeg > 0 ? -1 : 1);
  } else if (track.course.id !== 'nevada-city') {
    for (const bend of findBends(track, 0, track.length, 3, 250))
      crew('marshal', bend.peak, bend.turn === 1 ? -1 : 1);
  }
  const dressing = dressingFor(track.course.id);
  if (dressing) {
    // The evidence planner owns crowd placement on opted-in courses. Keep race mechanics/fixtures.
    const kept = c.out.filter((p) => !p.prop.startsWith('spectator:'));
    c.out.splice(0, c.out.length, ...kept);
  }
  let ledger: PlacementLedger | undefined;
  const frontage = registeredLook(track.course.id)?.frontage;
  if (urbanStyle(track.course) || frontage) {
    const args = [urbanStyle(track.course), urbanCorners(track.course.id), PERSON_SCALE] as const;
    const existing = c.out.map((p) => ({
      ...p,
      hx: boundsOf(p)?.hx ?? 0.6,
      hz: boundsOf(p)?.hz ?? 0.6,
    }));
    const memorialBox = planDedication(track);
    if (memorialBox) existing.push({ ...memorialBox, hx: 2.2, hz: 2.2 });
    const measured = frontage ? planFrontage(track, frontage, ...args, existing) : undefined;
    ledger = measured?.ledger;
    const town =
      measured ??
      (track.course.id === 'nevada-city'
        ? planNevadaCity(track, urbanCorners(track.course.id), existing)
        : planUrban(track, ...args));
    for (const p of town.placements) {
      // Buildings and trees stand on the actual terrain; curb furniture stands on the apron.
      const onLot =
        town.buildings.includes(p as (typeof town.buildings)[number]) ||
        (p.prop === 'yardTree' && Math.abs(p.lateral) > 8) ||
        p.prop === 'officeParking' ||
        (track.course.id === 'nevada-city' &&
          ['hillTownPine', 'hillTownPicket', 'popupTent:2'].includes(p.prop)) ||
        p.prop === 'residentialYard' ||
        p.prop === 'parkLawn' ||
        (p.prop.startsWith('dressing') &&
          Math.abs(p.lateral) > sidewalkOuter(track, p.s, Math.sign(p.lateral))) ||
        [
          'dressingTree',
          'dressingBareTree',
          'dressingPicket',
          'dressingWoodFence',
          'dressingWall',
        ].includes(p.prop);
      c.out.push(
        track.course.id === 'nevada-city' && p.prop === 'goldMine'
          ? {
              ...p,
              // The portal enters the bank at its threshold; a level building pad would
              // turn this small hillside prop into a tall freestanding pedestal.
              y:
                surfaceAt(field, p.x + Math.sin(p.yaw) * 0.55, p.z + Math.cos(p.yaw) * 0.55) - 0.03,
            }
          : track.course.id === 'nevada-city' &&
              town.buildings.includes(p as (typeof town.buildings)[number])
            ? seatLot(p, field, [HILL_TOWN_SIZES[p.prop]![0], HILL_TOWN_SIZES[p.prop]![2]])
            : track.course.id === 'early-birds' &&
                (p.building?.frontage === 'commercial/office-park' || p.prop === 'officeParking')
              ? seatLot(p, field)
              : onLot
                ? { ...p, y: surfaceAt(field, p.x, p.z) }
                : p,
      );
    }
    const reserved = measured?.occupied ?? town.buildings;
    c.feet.push(...reserved.map((p) => ({ x: p.x, z: p.z, r: Math.hypot(p.hx, p.hz) })));
  }
  const memorial = planDedication(track);
  if (memorial) {
    c.out.push({ ...memorial, y: surfaceAt(field, memorial.x, memorial.z) });
    c.feet.push({ x: memorial.x, z: memorial.z, r: 2.2 });
  }
  return {
    ...(ledger ? { ledger } : {}),
    placements: c.out,
    footprints: c.feet,
    ranches,
    drives,
    highway,
    strips: c.strips,
    crossings: c.crossings,
    lines,
    junctions,
    deadEnds,
    roadGaps,
    creeks: planCreeks(table),
    canals,
  };
}

/** Where the 20 m marker posts stand now: only on and just round a bend, where they help to read the line. */
export function markerStations(track: Track): number[] {
  const out: number[] = [];
  const reach = Math.round(30 / track.step);
  for (let s = 0; s <= track.length; s += 20) {
    const i = Math.round(s / track.step);
    let tight = 0;
    for (let j = Math.max(0, i - reach); j <= Math.min(track.samples.length - 1, i + reach); j++) {
      tight = Math.max(tight, Math.abs((track.samples[j] as { curvature: number }).curvature));
    }
    if (tight > 1 / 100) out.push(s);
  }
  return out;
}
