import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { hash2, smoothstep } from './noise';
import type { Vec3 } from './meshBuilder';
import { PROP } from './props/propPalette';
import type { PropBuilder } from './props/propKit';
import type { RoadsideSet } from './sceneryZones';
import type { TerrainField } from './terrainField';

/*
 * The interstate beside the first straight: two separate carriageways (9 m of asphalt each, a pale
 * shoulder line, a 10 m grass median), a grass strip about a metre above the race road, with static
 * cars and trucks on it. It comes in from far off to the left, runs parallel 22 m from the road's
 * centerline, then climbs onto its bridges at the corner: the overpass prop stands where the
 * highway meets the cross road's line.
 */

/** Lap metres a point of the highway's line stands apart. */
const STEP = 20;
/** The carriageways, in metres from the median's middle (positive toward the race road). */
const CENTRE = 9.5;
const ASPHALT = 9;
const MEDIAN = 10;
/** How far the deck of the bridges stands above the ground, metres, and how far off the ramp starts. */
export const DECK = 7;
const RAMP_REACH = 230;
const BRIDGE_HALF = 42.3;
/** How far the highway runs on beyond the bridges. */
const BEYOND = 150;
const RISE_TO = 45;

/** One point of the highway's median line: where, how high, and which way it runs. */
export interface HighwayPoint {
  readonly x: number;
  readonly z: number;
  /** The surface height at the median. */
  readonly y: number;
  /** The unit direction of the line (along the road's direction of travel). */
  readonly tx: number;
  readonly tz: number;
}

/** A car or truck standing on a carriageway. */
export interface Vehicle {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly truck: boolean;
  readonly color: number;
}

export interface HighwayPlan {
  readonly points: readonly HighwayPoint[];
  readonly vehicles: readonly Vehicle[];
  /** The index of the node where the bridge begins: the segment from it to the next is the prop's. */
  readonly bridgeFrom: number;
  /** Where the overpass prop stands: the middle of its span, the yaw turning its long axis along the highway. */
  readonly overpass: { readonly x: number; readonly z: number; readonly yaw: number };
}

/** The median's lateral offset from the road at lap `s`, from the set's profile of the near carriageway. */
function medianLateral(profile: readonly (readonly [number, number])[], s: number): number {
  const first = profile[0]!;
  const last = profile[profile.length - 1]!;
  if (s <= first[0]) return first[1] + CENTRE;
  if (s >= last[0]) return last[1] + CENTRE;
  for (let i = 1; i < profile.length; i++) {
    const [s0, l0] = profile[i - 1]!;
    const [s1, l1] = profile[i]!;
    if (s <= s1) return l0 + ((l1 - l0) * (s - s0)) / (s1 - s0) + CENTRE;
  }
  return last[1] + CENTRE;
}

const CAR_COLORS = [0xf1efe6, 0xc4271f, 0x2f6fb5, 0x2f2f33, 0xc9c4b4] as const;

/**
 * The highway of a recipe set (its `profile` is [lap metres, offset of the near carriageway]
 * pairs), and the overpass: where the line, carried straight on past the profile's last point,
 * meets the road after the turn (the cross road's line) at lap distance `bridgeS`.
 */
export function planHighway(
  track: Track,
  field: TerrainField,
  set: RoadsideSet,
  bridgeS: number,
): HighwayPlan | null {
  const profile = set.profile;
  if (!profile || profile.length === 0) return null;
  const sFrom = profile[0]![0];
  const sTo = profile[profile.length - 1]![0];
  // The line beside the road, then straight on along its last direction.
  const raw: { x: number; z: number }[] = [];
  for (let s = sFrom; s <= sTo; s += STEP) {
    const p = toWorld(track, s, -medianLateral(profile, s));
    raw.push({ x: p.x, z: p.z });
  }
  const a = raw[raw.length - 2]!;
  const e = raw[raw.length - 1]!;
  const len = Math.hypot(e.x - a.x, e.z - a.z);
  const [dx, dz] = [(e.x - a.x) / len, (e.z - a.z) / len];
  // The cross road's line: the road after the turn, carried back through the corner.
  const after = toWorld(track, bridgeS + 80, 0);
  const [ax, az] = [Math.sin(after.heading), -Math.cos(after.heading)];
  // Solve e + t d = after + u a for t (the metres on from the profile's end to the bridge).
  const det = dx * -az - dz * -ax;
  const t = Math.abs(det) < 1e-6 ? 100 : ((after.x - e.x) * -az - (after.z - e.z) * -ax) / det;
  const reach = Math.min(400, Math.max(40, t));
  const bridge = { x: e.x + dx * reach, z: e.z + dz * reach };
  // Straight on: nodes every STEP, then one exactly at each end of the bridge prop, between which
  // the prop draws the deck, then on again for BEYOND.
  const before = Math.max(0, reach - BRIDGE_HALF);
  const ahead = Math.max(1, Math.ceil(before / STEP));
  for (let k = 1; k <= ahead; k++) {
    const d = (before * k) / ahead;
    raw.push({ x: e.x + dx * d, z: e.z + dz * d });
  }
  const bridgeNode = raw.length - 1;
  for (let d = reach + BRIDGE_HALF; d <= reach + BRIDGE_HALF + BEYOND; d += STEP) {
    raw.push({ x: e.x + dx * d, z: e.z + dz * d });
  }
  const points: HighwayPoint[] = raw.map((p, i) => {
    const [p0, p1] = [raw[Math.max(0, i - 1)]!, raw[Math.min(raw.length - 1, i + 1)]!];
    const l = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
    const probe = field.probe(p.x, p.z);
    const ground = field.heightAt(p.x, p.z);
    // About a metre above the race road near it; a hand above the ground far from it.
    const near = 1 - smoothstep(40, 90, probe.distance);
    const base = ground + 0.3 + near * (probe.roadY + 1 - (ground + 0.3));
    const along = Math.abs((p.x - bridge.x) * dx + (p.z - bridge.z) * dz);
    const rise = (DECK - 1) * (1 - smoothstep(RISE_TO, RAMP_REACH, along));
    return { x: p.x, z: p.z, y: base + rise, tx: (p1.x - p0.x) / l, tz: (p1.z - p0.z) / l };
  });
  return {
    points,
    vehicles: planVehicles(points, bridge),
    bridgeFrom: bridgeNode,
    overpass: { x: bridge.x, z: bridge.z, yaw: Math.atan2(-dz, dx) },
  };
}

/** Static traffic: cars and a few trucks, more on the carriageway next to the race road, none on the bridges. */
function planVehicles(
  points: readonly HighwayPoint[],
  bridge: { x: number; z: number },
): Vehicle[] {
  const out: Vehicle[] = [];
  points.forEach((p, i) => {
    if (Math.hypot(p.x - bridge.x, p.z - bridge.z) < BRIDGE_HALF + 25) return;
    for (const side of [1, -1] as const) {
      // The near carriageway (toward the road) every 60 m or so, the far one every 100.
      if (hash2(i, side, 81) >= (side > 0 ? 0.75 : 0.25)) continue;
      const lane = side * (CENTRE + (hash2(i, side, 82) - 0.5) * 4);
      const shift = (hash2(i, side, 83) - 0.5) * STEP;
      const [rx, rz] = [-p.tz, p.tx];
      out.push({
        x: p.x + rx * lane + p.tx * shift,
        z: p.z + rz * lane + p.tz * shift,
        y: p.y,
        yaw: Math.atan2(-p.tz, p.tx),
        truck: hash2(i, side, 84) < 0.35,
        color: CAR_COLORS[Math.floor(hash2(i, side, 85) * CAR_COLORS.length)] as number,
      });
    }
  });
  return out;
}

/** A quad whose front faces up, whichever way round the corners came. */
function top(b: PropBuilder, a: Vec3, c: Vec3, d: Vec3, e: Vec3, color: number): void {
  const ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]);
  if (ny >= 0) b.quad(a, c, d, e, color);
  else b.quad(e, d, c, a, color);
}

/** Neutral asphalt for the highway and its ramp, the overpass's too (the old deck green reads lush). */
export const ASPHALT_COLOR = PROP.asphalt;
const GRASS = 0xcfa857;
const MEDIAN_GRASS = 0xb8a05a;
const SHOULDER = PROP.concrete;

/** The carriageways, median, shoulders and skirts, and the traffic, into the tile each piece falls in. */
export function addHighway(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  plan: HighwayPlan,
): void {
  // The cross-section: [from u, to u, color, lift], u from the median's middle toward the road.
  const half = MEDIAN / 2;
  const inner = half + 0.3;
  const outer = half + ASPHALT;
  const strips: readonly (readonly [number, number, number, number])[] = [
    [-half, half, MEDIAN_GRASS, -0.1],
    [half, inner, SHOULDER, 0],
    [inner, outer, ASPHALT_COLOR, 0],
    [outer, outer + 1.2, SHOULDER, 0],
    [-inner, -half, SHOULDER, 0],
    [-outer, -inner, ASPHALT_COLOR, 0],
    [-outer - 1.2, -outer, SHOULDER, 0],
  ];
  const skirt = outer + 1.2;
  const { points } = plan;
  for (let i = 0; i + 1 < points.length; i++) {
    if (i === plan.bridgeFrom) continue;
    const [p, q] = [points[i]!, points[i + 1]!];
    const tile = tileOf((p.x + q.x) / 2, (p.z + q.z) / 2);
    const at = (pt: HighwayPoint, u: number, lift: number): Vec3 => [
      pt.x - pt.tz * u,
      pt.y + lift,
      pt.z + pt.tx * u,
    ];
    for (const [u0, u1, color, lift] of strips) {
      top(tile, at(p, u0, lift), at(q, u0, lift), at(q, u1, lift), at(p, u1, lift), color);
    }
    // The skirt: a grass slope from each outer shoulder down to the ground, about 2:1.
    for (const side of [-1, 1] as const) {
      const foot = (pt: HighwayPoint): Vec3 => {
        const [ex, ez] = [pt.x - pt.tz * side * skirt, pt.z + pt.tx * side * skirt];
        const drop = Math.max(0, pt.y - field.heightAt(ex, ez));
        const run = Math.min(18, Math.max(3, drop * 2.2));
        const [x, z] = [ex - pt.tz * side * run, ez + pt.tx * side * run];
        return [x, Math.min(pt.y - 0.1, field.heightAt(x, z)), z];
      };
      top(tile, at(p, side * skirt, 0), at(q, side * skirt, 0), foot(q), foot(p), GRASS);
    }
  }
  for (const v of plan.vehicles) addVehicle(tileOf(v.x, v.z), v);
}

/** A box truck (a cab and a long cargo box) or a car (a body and a dark cabin), standing on the road. */
function addVehicle(b: PropBuilder, v: Vehicle): void {
  const [fx, fz] = [Math.cos(v.yaw), -Math.sin(v.yaw)];
  const at = (along: number, y: number): Vec3 => [v.x + fx * along, v.y + y, v.z + fz * along];
  if (v.truck) {
    b.box(at(3.6, 1.7), [6.2, 3.2, 2.5], 0xe8e4d8, v.yaw);
    b.box(at(-0.9, 1.35), [2.2, 2.5, 2.4], v.color, v.yaw);
  } else {
    b.box(at(0, 0.75), [4.4, 1.0, 1.8], v.color, v.yaw);
    b.box(at(-0.2, 1.4), [2.2, 0.6, 1.6], 0x2a3238, v.yaw, 0.8);
  }
}
