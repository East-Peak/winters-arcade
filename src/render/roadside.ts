import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { hash2 } from './noise';
import {
  roadsideSlots,
  shoulderAt,
  type SceneryTable,
  type SceneryZone,
  type RoadsideSlot,
  type Side,
} from './sceneryZones';
import { OVERPASS_HALF_LENGTH } from './props/structures';
import type { TerrainField } from './terrainField';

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
  /** A spectator's shirt, or a fence run's length: a number the builder reads. */
  readonly variant?: number;
}

/** A disc of ground the trees keep out of. */
export interface Footprint {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** A raised bank (the interstate) running beside the road. */
export interface Bank {
  readonly from: number;
  readonly to: number;
  readonly lateral: number;
  /** Cars and trucks standing on its top. */
  readonly vehicles: number;
  /** The stretch left out for an overpass: [from, to]. */
  readonly gap: readonly [number, number] | null;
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
}

export interface RoadsidePlan {
  readonly placements: readonly Placement[];
  readonly footprints: readonly Footprint[];
  readonly banks: readonly Bank[];
  readonly strips: readonly Strip[];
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
export const ON_ROAD = new Set(['startGantry', 'concreteBridge']);

const PI = Math.PI;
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
/** Local +z away from the road on `side`. */
const yawFromRoad = (h: number, side: Side): number => yawToRoad(h, side) + PI;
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
}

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
  const shoulder = shoulderAt(c.table, s).out;
  const rideable = ON_ROAD.has(prop) || lateral >= shoulder + 1;
  if (!rideable || lateral > MAX_LATERAL) return null;
  if (!extra.free && blocked(c.avoid, s, side, lateral)) return null;
  const p = toWorld(c.track, s, side * lateral);
  const ground = ON_ROAD.has(prop) ? p.y : c.field.heightAt(p.x, p.z) - 0.05;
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
    put(c, prop, start, side, lateral, (h, sd) => (sd > 0 ? yawAlong(h) : yawAlong(h) + PI), {
      free,
      ...(prop === 'fenceRun' ? { variant: length } : {}),
    });
  }
}

const sectionBounds = (zone: SceneryZone, slot: { s: number }): boolean =>
  slot.s >= zone.from && slot.s < zone.to;

/** The recipe set called `id` in `zone`, with its places. */
const slots = (zone: SceneryZone, id: string): RoadsideSlot[] =>
  roadsideSlots(zone, id).filter((p) => sectionBounds(zone, p));

const setOf = (zone: SceneryZone, id: string) => zone.recipe.roadside.find((r) => r.id === id);

const SPECTATOR_POSES = ['standing', 'armsUp', 'leaning'] as const;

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
    run(c, 'crowdBarrier', 5, from, to, side, barrierAt, [], true);
    let n = 0;
    for (let s = from + 1; s < to; s += spacing) {
      const j = hash2(Math.round(s * 10), side, seed);
      const pose = SPECTATOR_POSES[Math.floor(hash2(n, side, seed + 1) * 3)] as string;
      put(
        c,
        `spectator:${pose}`,
        s + (j - 0.5) * spacing * 0.6,
        side,
        spectatorAt + hash2(n, side, seed + 2) * 1.2,
        (h, sd) => yawToRoad(h, sd) + (hash2(n, sd, seed + 3) - 0.5) * 0.6,
        { variant: Math.floor(hash2(n, side, seed + 4) * 6), free: true },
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
): RoadsidePlan {
  const c: Ctx = {
    track,
    field,
    table,
    avoid: gameplayAvoid(track, balesLateral),
    out: [],
    feet: [],
    strips: [],
  };
  const banks: Bank[] = [];
  const baleRows = pieces(track.course, 'bales');
  const baleRanges = baleRows.map((r) => [r.from, r.to] as const);
  const baleGaps = baleRows.map((r) => ({
    side: r.side,
    s: (r.from + r.to) / 2,
    half: (r.to - r.from) / 2 + 8,
  }));

  // Farmsteads first: the fences leave gaps at their drives.
  const gaps: { side: Side; s: number; half: number }[] = [];
  for (const zone of table.zones) {
    const set = setOf(zone, 'farmstead');
    if (!set) continue;
    slots(zone, 'farmstead')
      .filter((p) => p.side > 0)
      .forEach((slot, n) => {
        const side: Side = n % 2 === 0 ? 1 : -1;
        const s = slot.s;
        // The barn's long side faces the road, 28 to 40 m back from its edge; the bin stands beside it.
        const back = set.lateral + hash2(n, 1, 71) * 8;
        const longSide = (h: number, sd: Side): number => (sd > 0 ? yawAlong(h) : yawAlong(h) + PI);
        put(c, n % 2 === 0 ? 'barn:red' : 'barn:white', s, side, back, longSide, { reach: 18 });
        put(c, 'grainBin', s + 17, side, back, yawToRoad, { reach: 8 });
        put(c, 'mailboxCluster', s - 6, side, 11, yawToRoad);
        const shoulder = shoulderAt(table, s).out;
        c.strips.push({ s: s - 6, width: 5, side, from: shoulder, to: back - 9.5 });
        if (n % 3 === 1)
          put(c, 'tractorWagon', s + 8, side, 17, (h, sd) => yawAlong(h) + (sd > 0 ? 0 : PI), {
            reach: 8,
          });
        gaps.push({ side, s: s - 6, half: 7 });
      });
  }

  for (const zone of table.zones) {
    const id = (name: string): RoadsideSlot[] => slots(zone, name);

    // --- fences and poles along the road
    for (const [name, prop, length] of [
      ['wire-fence', 'fenceRun', 18],
      ['rail-fence', 'fenceRail', 7.2],
    ] as const) {
      const set = setOf(zone, name);
      if (!set) continue;
      const [lo, hi] = [
        Math.max(zone.from, set.span?.[0] ?? zone.from),
        Math.min(zone.to, set.span?.[1] ?? zone.to),
      ];
      for (const side of (set.side === 0 ? [-1, 1] : [set.side]) as Side[]) {
        run(c, prop, length, lo, hi, side, set.lateral, gaps);
      }
    }
    const pole = setOf(zone, 'utility-pole');
    if (pole) {
      const [lo, hi] = [
        Math.max(zone.from, pole.span?.[0] ?? zone.from),
        Math.min(zone.to, pole.span?.[1] ?? zone.to),
      ];
      for (const side of (pole.side === 0 ? [-1, 1] : [pole.side]) as Side[]) {
        run(c, 'utilityPoleSpan', 35.4, lo, hi, side, pole.lateral, []);
      }
    }

    // --- single things by their sets
    const simple: [string, string, (h: number, side: Side) => number][] = [
      ['standpipe', 'standpipe', yawToRoad],
      ['pipe-gate', 'pipeGate', yawToRoad],
      ['culvert-headwall', 'culvertHeadwall', yawToRoad],
      ['hay-stack', 'hayStack', yawToRoad],
      ['weathered-barn', 'barn:white', yawToRoad],
      ['ranchette', 'farmhouse', yawToRoad],
      ['tank-house', 'tankHouse', yawToRoad],
      ['produce-stand', 'produceStand', yawToRoad],
      ['mailbox-cluster', 'mailboxCluster', yawToRoad],
      ['orchard-tractor', 'tractorWagon', (h, sd) => yawAlong(h) + (sd > 0 ? 0 : PI)],
      ['haul-truck', 'haulingTruck', (h, sd) => yawAlong(h) + (sd > 0 ? 0 : PI)],
      ['highway-sign', 'highwaySign', yawToRiders],
      ['mile-marker', 'mileMarker', yawToRiders],
      ['school', 'schoolBuilding', yawToRoad],
      ['ditch', 'ditchSegment', (h) => yawAlong(h)],
      ['lamp-post', 'lampPost', yawToRoad],
    ];
    for (const [name, prop, yaw] of simple) {
      id(name).forEach((slot) => {
        const reach =
          prop === 'schoolBuilding'
            ? 24
            : prop === 'farmhouse'
              ? 12
              : prop === 'haulingTruck'
                ? 16
                : prop === 'barn:white'
                  ? 18
                  : undefined;
        put(c, prop, slot.s, slot.side, slot.lateral, yaw, reach ? { reach } : {});
      });
    }

    // A gate opens onto a drive: a gravel apron from the shoulder to just past the gate.
    for (const slot of id('pipe-gate')) {
      const shoulder = shoulderAt(table, slot.s).out;
      c.strips.push({
        s: slot.s,
        width: 4.5,
        side: slot.side,
        from: shoulder,
        to: slot.lateral + 3,
      });
    }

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
        crowdSet.lateral,
        Math.round(crowdSet.span[0]),
      );
    }

    // --- the interstate and its towers
    const bank = setOf(zone, 'embankment');
    if (bank) {
      const over = id('overpass').find((p) => p.side < 0);
      const span = bank.span ?? [zone.from, zone.to];
      banks.push({
        from: Math.max(zone.from, span[0]),
        to: Math.min(zone.to, span[1]),
        lateral: bank.lateral,
        vehicles: bank.count ?? 0,
        gap: over ? [over.s - OVERPASS_HALF_LENGTH, over.s + OVERPASS_HALF_LENGTH] : null,
      });
      for (let s = Math.max(zone.from, span[0]) + 40; s < Math.min(zone.to, span[1]); s += 40) {
        const p = toWorld(track, s, -bank.lateral);
        c.feet.push({ x: p.x, z: p.z, r: 44 });
      }
    }
    for (const slot of id('overpass').filter((p) => p.side < 0)) {
      put(c, 'highwayOverpass', slot.s, -1, slot.lateral, (h) => yawX(h), {
        free: true,
        reach: 50,
      });
    }
    for (const slot of id('lattice-tower').filter((p) => p.side < 0)) {
      put(c, 'latticeTower', slot.s, -1, slot.lateral, (h) => yawAcross(h), {
        free: true,
        reach: 10,
      });
    }

    // --- signs before the zone's main bend, and the turn diamond
    const stop = setOf(zone, 'stop-sign');
    if (stop) {
      const [bend] = findBends(track, zone.from, zone.to + 200, 1, 50);
      const at = stop.at?.[0] ?? (bend ? bend.start - 25 : null);
      if (at !== null && at >= zone.from && at < zone.to) {
        put(c, 'stopSign', at, 1, stop.lateral, yawToRiders);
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
        const cut = setOf(zone, 'road-cut');
        if (cut) {
          // The uphill side of the bend: wherever the ground is higher 30 m off.
          const mid = toWorld(track, bend.peak, 0);
          const r = toWorld(track, bend.peak, 30);
          const l = toWorld(track, bend.peak, -30);
          const up: Side = field.heightAt(r.x, r.z) >= field.heightAt(l.x, l.z) ? 1 : -1;
          void mid;
          put(c, 'roadCut', bend.peak, up, cut.lateral, yawToRoad, { reach: 12 });
        }
      }
    }
    const guard = setOf(zone, 'guardrail');
    if (guard) {
      for (const bend of bends(guard.count ?? 3, 200)) {
        const outside: Side = bend.turn > 0 ? -1 : 1;
        run(
          c,
          'guardrail',
          11.4,
          bend.start - 8,
          Math.max(bend.end + 8, bend.start + 40),
          outside,
          guard.lateral,
          baleGaps,
        );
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
    const bridge = setOf(zone, 'narrow-bridge');
    if (bridge) {
      const lows: { s: number; y: number }[] = [];
      for (const p of track.samples) {
        if (p.s < zone.from + 60 || p.s > zone.to - 60) continue;
        const near = track.samples.filter((q) => Math.abs(q.s - p.s) <= 40);
        if (near.every((q) => q.y >= p.y)) lows.push({ s: p.s, y: p.y });
      }
      lows.sort((a, b) => a.y - b.y);
      const chosen: number[] = [];
      for (const l of lows) {
        if (chosen.length < (bridge.count ?? 2) && chosen.every((s) => Math.abs(s - l.s) > 250))
          chosen.push(l.s);
      }
      for (const s of chosen.sort((a, b) => a - b)) {
        put(c, 'concreteBridge', s, 1, 0, (h) => yawAlong(h), { free: true });
        put(c, 'diamondSign:narrowBridge', s - 75, 1, bridge.lateral, yawToRiders);
      }
    }
    for (const slot of id('canal').filter((p) => p.side > 0)) {
      for (const side of [-1, 1] as const) {
        // The canal sits on the highest ground along its length, so its water stays above the ground.
        let y = -Infinity;
        for (let d = 9.5; d <= 22; d += 2.5) {
          const q = toWorld(track, slot.s, side * d);
          y = Math.max(y, field.heightAt(q.x, q.z));
        }
        put(c, 'canalSegment', slot.s, side, 9.5, yawFromRoad, {
          free: true,
          reach: 14,
          y: y - 0.1,
        });
      }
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

  return { placements: c.out, footprints: c.feet, banks, strips: c.strips };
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
