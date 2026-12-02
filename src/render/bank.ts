import { OVERPASS_HALF_LENGTH } from './props/structures';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { smoothstep } from './noise';
import { HALF_WIDTH, SHOULDER_DROP } from './roadMesh';
import { surfaceAt } from './terrainMesh';
import type { Vec3 } from './meshBuilder';
import { PALETTE } from './palette';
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
/** The nearest the highway's slopes come to the race road's centerline, metres: outside its widest shoulder. */
export const CLEAR_OF_ROAD = 9.2;
/** The nearest the highway's median comes to the race road: the near carriageway, shoulder and skirt top fit between. */
const MEDIAN_CLEAR = 46;
/** The carriageways, in metres from the median's middle (positive toward the race road). */
export const CENTRE = 9.5;
const ASPHALT = 9;
const MEDIAN = 10;
/** How far the deck of the bridges stands above the ground, metres, and how far off the ramp starts. */
export const DECK = 7;
const RAMP_REACH = 170;
const BRIDGE_HALF = OVERPASS_HALF_LENGTH;
/** How far the highway runs on beyond the bridges. */
const BEYOND = 150;
const RISE_TO = 24;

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

/** The road the highway bridges: a line from near the race road through the opening to beyond it. */
export interface CrossRoad {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  /** Its unit direction, from the race road toward the far end (the direction the race road runs after the turn). */
  readonly dx: number;
  readonly dz: number;
  /** For a stub that leaves the race road: the shoulder's outer edge, so its first pieces follow the shoulder's slope. */
  readonly shoulder?: number;
}

export interface HighwayPlan {
  readonly points: readonly HighwayPoint[];
  /** The index of the node where the bridge begins: the segment from it to the next is the prop's. */
  readonly bridgeFrom: number;
  /** Where the overpass prop stands: the middle of its span, the yaw turning its long axis along the highway. */
  readonly crossRoad: CrossRoad;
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
  // The highway crosses the cross road square: its direction at the bridge is turned to be square to it.
  let [px, pz] = [-az, ax];
  if (px * dx + pz * dz < 0) [px, pz] = [az, -ax];
  const entry = { x: bridge.x - px * BRIDGE_HALF, z: bridge.z - pz * BRIDGE_HALF };
  // The parallel run gives way to the curve early enough to leave room for it before the bridge.
  while (
    raw.length > 3 &&
    Math.hypot(raw.at(-1)!.x - bridge.x, raw.at(-1)!.z - bridge.z) < BRIDGE_HALF + 40
  ) {
    raw.pop();
  }
  const e2 = raw[raw.length - 1]!;
  const a2 = raw[raw.length - 2]!;
  const l2 = Math.hypot(e2.x - a2.x, e2.z - a2.z);
  const [tx0, tz0] = [(e2.x - a2.x) / l2, (e2.z - a2.z) / l2];
  // From the profile's end to the bridge's near end: the line carried on, blended into the bridge's
  // axis carried back, so it leaves along one and arrives along the other.
  const span = Math.hypot(entry.x - e2.x, entry.z - e2.z);
  const ahead = Math.max(1, Math.ceil(span / STEP));
  for (let i = 1; i <= ahead; i++) {
    const u = i / ahead;
    const w = u * u * (3 - 2 * u);
    const out = { x: e2.x + tx0 * span * u, z: e2.z + tz0 * span * u };
    const back = { x: entry.x - px * span * (1 - u), z: entry.z - pz * span * (1 - u) };
    raw.push({ x: out.x + (back.x - out.x) * w, z: out.z + (back.z - out.z) * w });
  }
  const bridgeNode = raw.length - 1;
  // The curve in to the bridge must not swing the carriageways over the race road: where the
  // median comes closer to the road than MEDIAN_CLEAR, it is moved straight away from the road.
  for (let i = 0; i < bridgeNode; i++) {
    const p = raw[i]!;
    const near = field.probe(p.x, p.z);
    // Eased in over the stretch before the bridge, so the line leaves its run beside the road smoothly.
    const share = smoothstep(990, 1050, near.s);
    const clear = 31.6 + (MEDIAN_CLEAR - 31.6) * share;
    if (near.distance >= clear) continue;
    const road = toWorld(track, near.s, 0);
    const [ux, uz] = [(p.x - road.x) / (near.distance || 1), (p.z - road.z) / (near.distance || 1)];
    p.x += ux * (clear - near.distance);
    p.z += uz * (clear - near.distance);
  }
  for (
    let d = BRIDGE_HALF;
    d <= BRIDGE_HALF + BEYOND;
    d += d === BRIDGE_HALF ? 2 * BRIDGE_HALF : STEP
  ) {
    raw.push({ x: bridge.x + px * d, z: bridge.z + pz * d });
  }
  // The cross road: from just clear of the race road, through the bridge, and on 40 m past its far foot.
  let start = { x: bridge.x, z: bridge.z };
  for (let m = 0; m < 400; m += 2) {
    const p = { x: bridge.x + ax * m, z: bridge.z + az * m };
    start = p;
    if (field.probe(p.x, p.z).distance < 8) break;
  }
  const crossRoad: CrossRoad = {
    ax: start.x,
    az: start.z,
    bx: bridge.x - ax * 65,
    bz: bridge.z - az * 65,
    dx: ax,
    dz: az,
  };
  const points: HighwayPoint[] = raw.map((p, i) => {
    const [p0, p1] = [raw[Math.max(0, i - 1)]!, raw[Math.min(raw.length - 1, i + 1)]!];
    const l = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
    const probe = field.probe(p.x, p.z);
    const ground = field.heightAt(p.x, p.z);
    // About a metre above the race road near it; a hand above the ground far from it.
    const near = 1 - smoothstep(40, 90, probe.distance);
    const base = ground + 0.3 + near * (probe.roadY + 1 - (ground + 0.3));
    const along = Math.hypot(p.x - bridge.x, p.z - bridge.z);
    const rise = (DECK - 1) * (1 - smoothstep(RISE_TO, RAMP_REACH, along));
    // The two nodes at the bridge's ends run exactly along its axis, so the highway meets the prop square.
    const square = i === bridgeNode || i === bridgeNode + 1;
    return {
      x: p.x,
      z: p.z,
      y: base + rise,
      tx: square ? px : (p1.x - p0.x) / l,
      tz: square ? pz : (p1.z - p0.z) / l,
    };
  });
  return {
    points,
    bridgeFrom: bridgeNode,
    overpass: { x: bridge.x, z: bridge.z, yaw: Math.atan2(-pz, px) },
    crossRoad,
  };
}

/** A quad whose front faces up, whichever way round the corners came. */
function top(b: PropBuilder, a: Vec3, c: Vec3, d: Vec3, e: Vec3, color: number): void {
  const ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]);
  if (ny >= 0) b.quad(a, c, d, e, color);
  else b.quad(e, d, c, a, color);
}

/** Neutral asphalt for the highway and its ramp, the overpass's too (the old deck green reads lush). */
export const ASPHALT_COLOR = PROP.asphalt;
const GRASS = 0xa6a35a;
const SHOULDER_COLOR = 0xb9aa98;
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
        // The slope stops short of the race road: its foot stays clear of the road's shoulder.
        let run = Math.min(18, Math.max(3, drop * 2.2));
        let [x, z] = [ex - pt.tz * side * run, ez + pt.tx * side * run];
        while (run > 0.5 && field.probe(x, z).distance < CLEAR_OF_ROAD) {
          run -= 0.5;
          [x, z] = [ex - pt.tz * side * run, ez + pt.tx * side * run];
        }
        return [x, Math.min(pt.y - 0.1, field.heightAt(x, z)), z];
      };
      top(tile, at(p, side * skirt, 0), at(q, side * skirt, 0), foot(q), foot(p), GRASS);
    }
  }
  addCrossRoad(tileOf, field, plan.crossRoad);
}

/** The cross road under the bridge: asphalt with edge lines and pale shoulders, lying on the ground in 12 m pieces. */
export function addCrossRoad(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  road: CrossRoad,
): void {
  const length = Math.hypot(road.bx - road.ax, road.bz - road.az);
  const [ux, uz] = [(road.bx - road.ax) / length, (road.bz - road.az) / length];
  const pieces = Math.ceil(length / (road.shoulder === undefined ? 12 : 4));
  const at = (m: number, u: number, lift: number): Vec3 => {
    const x = road.ax + ux * m - uz * u;
    const z = road.az + uz * m + ux * u;
    let y = surfaceAt(field, x, z);
    if (road.shoulder !== undefined) {
      // On the race road's shoulder the surface stands above the ground, falling from the asphalt's edge.
      const near = field.probe(x, z);
      if (near.distance < road.shoulder) {
        const slope =
          near.roadY -
          (SHOULDER_DROP * Math.max(0, near.distance - HALF_WIDTH)) / (road.shoulder - HALF_WIDTH);
        y = Math.max(y, slope);
      }
    }
    return [x, y + lift, z];
  };
  const bands: readonly (readonly [number, number, number, number])[] = [
    [-5, -3.5, SHOULDER_COLOR, 0.06],
    [-3.5, 3.5, PALETTE.asphalt, 0.07],
    [-3.2, -3.0, PALETTE.edgeLine, 0.08],
    [3.0, 3.2, PALETTE.edgeLine, 0.08],
    [3.5, 5, SHOULDER_COLOR, 0.06],
  ];
  for (let i = 0; i < pieces; i++) {
    const [m0, m1] = [(length * i) / pieces, (length * (i + 1)) / pieces];
    const tile = tileOf(road.ax + ux * (m0 + m1) * 0.5, road.az + uz * (m0 + m1) * 0.5);
    for (const [u0, u1, color, lift] of bands) {
      top(tile, at(m0, u0, lift), at(m1, u0, lift), at(m1, u1, lift), at(m0, u1, lift), color);
    }
  }
}
