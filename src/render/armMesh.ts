import { edgeAt, setbackAt, shoulderFraction } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { Vec3 } from './meshBuilder';
import { smoothstep } from './noise';
import { PALETTE } from './palette';
import { HALF_WIDTH, SHOULDER_DROP } from './roadMesh';
import type { PropBuilder } from './props/propKit';
import type { Side } from './sceneryZones';
import type { TerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';

/*
 * A road that leaves the race road: a side road at a T, or the cross road under the overpass. One
 * plain strip that begins where its edges leave the race road's asphalt, and nothing of it on that
 * asphalt: corner flares round the two corners, the race road's own edge line is left broken
 * across the mouth (the road mesh reads `gap`), the arm's edge lines curve round the flares and end
 * at the race road's edge.
 */

/** Where an arm is: a point on its axis (on or inside the race road), where it ends, and how it is drawn. */
export interface Arm {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  /** Its unit direction, from the race road toward the far end. */
  readonly dx: number;
  readonly dz: number;
  /** The race road's shoulder outer edge, so the first pieces follow the shoulder's slope. */
  readonly shoulder?: number;
  /** Total width, metres (6 for a side road, 7 for the cross road). */
  readonly width?: number;
  /** A side road has a stop line and no center line or pale shoulders; the cross road is the race road's own kind. */
  readonly style?: 'stub' | 'road';
  /** A stop line across the right-hand lane near the mouth, and the center line (if any) begins beyond it. */
  readonly stopBar?: boolean;
}

/** The outer edge of the race road's asphalt, metres from its centerline. */
export const ASPHALT_EDGE = HALF_WIDTH;
/** How far from the race road's asphalt the arm takes to settle on the one level of its mouth, metres. */
const MOUTH_LEVEL_OVER = 8;
/** The arm comes down from the race road's level to the ground over this many metres from its mouth. */
export const EASE = 40;
/** Radius of each corner flare, metres. */
export const FLARE = 6;
/** How far the arm's edge lines sit inside its edge, between these offsets. */
const LINE = [0.2, 0.34] as const;
const PALE = 0xb9aa98;

/** Metres from (x, z) to the road's centerline, and the lap distance and side of its nearest point. */
export function roadReach(
  track: Track,
  x: number,
  z: number,
): { distance: number; s: number; side: Side } {
  const { samples } = track;
  let best = Infinity;
  let at = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]!;
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 < best) {
      best = d2;
      at = i;
    }
  }
  // Between the nearest sample and its two neighbours, the nearest point of the polyline.
  let distance = Math.sqrt(best);
  let s = samples[at]!.s;
  for (const j of [at - 1, at]) {
    const p = samples[j];
    const q = samples[j + 1];
    if (!p || !q) continue;
    const [ex, ez] = [q.x - p.x, q.z - p.z];
    const t = Math.min(1, Math.max(0, ((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez)));
    const d = Math.hypot(x - (p.x + ex * t), z - (p.z + ez * t));
    if (d < distance) {
      distance = d;
      s = p.s + (q.s - p.s) * t;
    }
  }
  const road = toWorld(track, s, 0);
  const lateral = (x - road.x) * Math.cos(road.heading) + (z - road.z) * Math.sin(road.heading);
  return { distance, s, side: lateral >= 0 ? 1 : -1 };
}

/** The geometry an arm works out from the road: where its edges leave the asphalt, and the flares. */
export interface Mouth {
  /** The axis's own unit direction and its right (the arm seen from the road). */
  readonly n: readonly [number, number];
  readonly r: readonly [number, number];
  readonly halfWidth: number;
  /** Axis distance, from the arm's point A, at which each edge (left, right) leaves the asphalt. */
  readonly exit: readonly [number, number];
  /** Axis distance of the first full row of the arm, both edges clear of the asphalt. */
  readonly start: number;
  /** Axis distance at which the axis itself leaves the asphalt (the center line begins there). */
  readonly axisExit: number;
  /** The race road's own height where the arm's axis leaves its asphalt: the level the arm meets it at. */
  readonly level: number;
  /** The corner points on the road's edge, and the flare's far points: [left, right]. */
  readonly corners: readonly [Vec3, Vec3];
  readonly flareEnds: readonly [readonly [Vec3, Vec3], readonly [Vec3, Vec3]];
  /** The stretch of the race road's edge the mouth breaks: its side and lap range. */
  readonly gap: { readonly side: Side; readonly from: number; readonly to: number };
}

const point = (arm: Arm, t: number, u: number): [number, number] => {
  const [nx, nz] = [arm.dx, arm.dz];
  return [arm.ax + nx * t - nz * u, arm.az + nz * t + nx * u];
};

/** Works out the mouth of an arm: where its two edges leave the race road's asphalt, and the flares' ends. */
export function planMouth(track: Track, arm: Arm): Mouth {
  const w = (arm.width ?? 7) / 2;
  const inside = (t: number, u: number) => {
    const reach = roadReach(track, ...point(arm, t, u));
    return reach.distance < edgeAt(track, reach.s, reach.side) + 0.001;
  };
  /** Where a line along the arm at offset `u` last stands on the asphalt, walking in from far out; null if never. */
  const leaves = (u: number): number | null => {
    let t = 40;
    while (t > -30 && !inside(t, u)) t -= 0.05;
    if (t <= -29.9) return null;
    // Refine by bisection to a millimetre, inside to out.
    let [lo, hi] = [t, t + 0.05];
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) / 2;
      if (inside(mid, u)) lo = mid;
      else hi = mid;
    }
    return hi;
  };
  const raw = [leaves(-w), leaves(w)];
  // An edge line that never touches the asphalt (the arm meets a bend slantwise) leaves where the other does.
  const found = [raw[0] ?? raw[1] ?? 0, raw[1] ?? raw[0] ?? 0];
  // An arm that runs straight on from a bend has one edge on the race road's own edge for tens of metres
  // before the other leaves it; the corner of that early edge is taken no further back than two flares from
  // the first full row, or the fan from the row to it is a long dark sliver along the road's edge.
  const first = Math.max(found[0]!, found[1]!);
  const exits = found.map((t) => Math.max(t, first - 2 * FLARE));
  const corners: Vec3[] = [];
  const ends: [Vec3, Vec3][] = [];
  const gapS: number[] = [];
  let gapSide: Side = 1;
  [-1, 1].forEach((sigma, e) => {
    const t = exits[e]!;
    const [ex, ez] = point(arm, t, sigma * w);
    const here = roadReach(track, ex, ez);
    gapSide = here.side;
    corners.push([ex, 0, ez]);
    // The flare ends: along the arm's edge FLARE out, and along the road's edge FLARE away from the arm.
    const [fx, fz] = point(arm, t + FLARE, sigma * w);
    const road = toWorld(track, here.s, 0);
    const tangent: [number, number] = [Math.sin(road.heading), -Math.cos(road.heading)];
    const away = arm.dz * -1 * sigma * tangent[0] + arm.dx * sigma * tangent[1] >= 0 ? 1 : -1;
    const bs = here.s + away * FLARE;
    const b = toWorld(track, bs, here.side * edgeAt(track, bs, here.side));
    gapS.push(here.s, bs);
    ends.push([
      [fx, 0, fz],
      [b.x, 0, b.z],
    ]);
  });
  const axis = leaves(0) ?? exits[0]!;
  const meet = roadReach(track, ...point(arm, axis, 0));
  return {
    axisExit: axis,
    level: toWorld(track, meet.s, 0).y,
    n: [arm.dx, arm.dz],
    r: [-arm.dz, arm.dx],
    halfWidth: w,
    exit: [exits[0]!, exits[1]!],
    start: Math.max(exits[0]!, exits[1]!),
    corners: [corners[0]!, corners[1]!],
    flareEnds: [ends[0]!, ends[1]!],
    gap: { side: gapSide, from: Math.min(...gapS), to: Math.max(...gapS) },
  };
}

/** A quad whose front faces up, whichever way round the corners came. */
function top(b: PropBuilder, a: Vec3, c: Vec3, d: Vec3, e: Vec3, color: number): void {
  const ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]);
  if (ny >= 0) b.quad(a, c, d, e, color);
  else b.quad(e, d, c, a, color);
}
function topTri(b: PropBuilder, a: Vec3, c: Vec3, d: Vec3, color: number): void {
  const ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]);
  if (ny >= 0) b.tri(a, c, d, color);
  else b.tri(a, d, c, color);
}

/** Draws an arm into the tile of each piece: asphalt, lines, flares, and (for a side road) the stop line. */
export function addArm(
  tileOf: (x: number, z: number) => PropBuilder,
  field: TerrainField,
  track: Track,
  arm: Arm,
  mouth: Mouth = planMouth(track, arm),
): void {
  const length = Math.hypot(arm.bx - arm.ax, arm.bz - arm.az);
  const style = arm.style ?? 'road';
  const w = mouth.halfWidth;
  const yAt = (x: number, z: number, lift: number): Vec3 => {
    let y = surfaceAt(field, x, z);
    if (arm.shoulder !== undefined) {
      // On the race road's shoulder the surface stands above the ground, falling from the asphalt's edge
      // (from the road's own level at the nearest point of its centerline, between samples).
      const near = roadReach(track, x, z);
      if (near.distance < Math.abs(setbackAt(track, near.s, near.side * arm.shoulder))) {
        const slope =
          toWorld(track, near.s, 0).y -
          SHOULDER_DROP * shoulderFraction(track, near.s, near.side * near.distance, arm.shoulder);
        y = Math.max(y, slope);
      }
    }
    // The arm meets the race road at the race road's own level and comes down to the ground over its
    // first 40 m: no step, and no raised wedge, where it joins.
    const t = (x - arm.ax) * arm.dx + (z - arm.az) * arm.dz;
    const w = 1 - smoothstep(0, EASE, t - mouth.start);
    if (w <= 0) return [x, y + lift, z];
    // Right at the race road it is the level of the nearest point of that road, which climbs along
    // the mouth; a few metres off it is the one level of the mouth.
    const reach = roadReach(track, x, z);
    const own = toWorld(track, reach.s, 0).y;
    const off = smoothstep(
      edgeAt(track, reach.s, reach.side) + 0.5,
      edgeAt(track, reach.s, reach.side) + MOUTH_LEVEL_OVER,
      reach.distance,
    );
    const level = own + (mouth.level - own) * off;
    return [x, y + (level - y) * w + lift, z];
  };
  const at = (t: number, u: number, lift: number): Vec3 => {
    const [x, z] = point(arm, t, u);
    return yAt(x, z, lift);
  };
  const tile = (t: number): PropBuilder => tileOf(...point(arm, t, 0));
  const LIFT = 0.06;

  // The rows of the arm: 4 m pieces for the first 24 m, 12 m beyond.
  const rows: number[] = [];
  for (let t = mouth.start; t < length; t += t - mouth.start < 24 ? 4 : 12) rows.push(t);
  rows.push(length);
  const bands: readonly (readonly [number, number, number, number])[] =
    style === 'road'
      ? [
          [-w - 1.4, -w, PALE, 0.04],
          [-w, w, PALETTE.asphalt, LIFT - 0.01],
          [w, w + 1.4, PALE, 0.04],
          [-w + LINE[0], -w + LINE[1], PALETTE.edgeLine, LIFT],
          [w - LINE[1], w - LINE[0], PALETTE.edgeLine, LIFT],
          [-0.22, -0.08, PALETTE.yellowLine, LIFT],
          [0.08, 0.22, PALETTE.yellowLine, LIFT],
        ]
      : [
          [-w, w, PALETTE.asphalt, LIFT - 0.01],
          [-w + LINE[0], -w + LINE[1], PALETTE.edgeLine, LIFT],
          [w - LINE[1], w - LINE[0], PALETTE.edgeLine, LIFT],
        ];
  // The edge lines begin where the flares end.
  const lineStart = mouth.start + FLARE;
  for (let i = 0; i + 1 < rows.length; i++) {
    const [t0, t1] = [rows[i]!, rows[i + 1]!];
    const piece = tile((t0 + t1) / 2);
    for (const [u0, u1, color, lift] of bands) {
      // The edge lines and the pale shoulders begin where the flares end; the center line where the
      // axis itself clears the asphalt.
      const from =
        color === PALETTE.edgeLine || color === PALE
          ? lineStart
          : color === PALETTE.yellowLine
            ? mouth.axisExit + (arm.stopBar ? 3.6 : 0.3)
            : t0;
      if (t1 <= from) continue;
      const a = Math.max(t0, from);
      top(piece, at(a, u0, lift), at(t1, u0, lift), at(t1, u1, lift), at(a, u1, lift), color);
    }
  }

  // The mouth: one outline of asphalt from the first row's edges, out round the two flares (a quadratic with
  // the corner as its control point, from the arm's edge to the race road's edge), and along the race road's
  // own edge (a hand inside it, so no sliver of shoulder can show between the two), filled as one piece. The
  // arm's edge lines follow the flare curves.
  const steps = 8;
  const curves = [0, 1].map((e) => {
    const corner = mouth.corners[e]!;
    const [a, b] = mouth.flareEnds[e]!;
    const out: [number, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const q = k / steps;
      let x = (1 - q) ** 2 * a[0] + 2 * q * (1 - q) * corner[0] + q * q * b[0];
      let z = (1 - q) ** 2 * a[2] + 2 * q * (1 - q) * corner[2] + q * q * b[2];
      // The curve never cuts into the race road's asphalt, however sharply the road bends here.
      const near = roadReach(track, x, z);
      if (near.distance < edgeAt(track, near.s, near.side) + 0.01) {
        const c = toWorld(track, near.s, 0);
        const [vx, vz] = [x - c.x, z - c.z];
        const l = Math.hypot(vx, vz) || 1;
        [x, z] = [
          c.x + (vx / l) * (edgeAt(track, near.s, near.side) + 0.01),
          c.z + (vz / l) * (edgeAt(track, near.s, near.side) + 0.01),
        ];
      }
      out.push([x, z]);
    }
    return out;
  });
  const alongOf = (p: readonly [number, number]): number =>
    (p[0] - arm.ax) * mouth.n[0] + (p[1] - arm.az) * mouth.n[1];
  const outline: [number, number][] = [point(arm, mouth.start, -w)];
  if (alongOf(curves[0]![0]!) < mouth.start) outline.push(...curves[0]!);
  else outline.push(...curves[0]!.slice(1));
  // Along the race road's edge from the left flare's foot to the right flare's.
  const foot = (e: number): number => roadReach(track, ...curves[e]![steps]!).s;
  const [sL, sR] = [foot(0), foot(1)];
  const edgeSteps = Math.max(1, Math.ceil(Math.abs(sR - sL) / 2));
  for (let k = 1; k < edgeSteps; k++) {
    const road = toWorld(track, sL + ((sR - sL) * k) / edgeSteps, 0);
    const side = mouth.gap.side;
    const lateral = side * (edgeAt(track, sL + ((sR - sL) * k) / edgeSteps, side) - 0.3);
    outline.push([
      road.x + Math.cos(road.heading) * lateral,
      road.z + Math.sin(road.heading) * lateral,
    ]);
  }
  const right = [...curves[1]!].reverse();
  if (alongOf(right[right.length - 1]!) < mouth.start) outline.push(...right);
  else outline.push(...right.slice(0, -1));
  outline.push(point(arm, mouth.start, w));
  const fill = tileOf(...point(arm, mouth.start, 0));
  for (const tri of earClip(outline)) {
    const [p, q, r] = tri.map((idx) => yAt(outline[idx]![0], outline[idx]![1], LIFT - 0.01)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    topTri(fill, p, q, r, PALETTE.asphalt);
  }
  // The edge line round each curve, a hand inside it: the arm's own inset at the arm's end, none at the road's edge.
  for (const e of [0, 1]) {
    const corner = mouth.corners[e]!;
    const flare = tileOf(corner[0], corner[2]);
    const curve = curves[e]!.map(([x, z]) => yAt(x, z, LIFT - 0.01));
    for (let k = 0; k < steps; k++) {
      const strip = (p: Vec3, q: number): [Vec3, Vec3] => {
        const [dx, dz] = [corner[0] - p[0], corner[2] - p[2]];
        const l = Math.hypot(dx, dz) || 1;
        const f = 1 - q;
        return [
          yAt(p[0] + (dx / l) * LINE[0] * f, p[2] + (dz / l) * LINE[0] * f, LIFT),
          yAt(p[0] + (dx / l) * LINE[1] * f, p[2] + (dz / l) * LINE[1] * f, LIFT),
        ];
      };
      const [p0, p1] = [strip(curve[k]!, k / steps), strip(curve[k + 1]!, (k + 1) / steps)];
      top(flare, p0[0], p0[1], p1[1], p1[0], PALETTE.edgeLine);
    }
  }

  // A side road: a stop line across its right-hand lane (as seen leaving it), 2 to 3 m from the mouth.
  if (style === 'stub' || arm.stopBar) {
    const t = mouth.start + 2.2;
    const lane: [number, number] = [-(w - 0.4), -0.15];
    top(
      tile(t),
      at(t, lane[0], LIFT),
      at(t + 0.5, lane[0], LIFT),
      at(t + 0.5, lane[1], LIFT),
      at(t, lane[1], LIFT),
      PALETTE.edgeLine,
    );
  }
}

/**
 * Triangulates a simple polygon of (x, z) points (either winding) by ear clipping, as index triples. A polygon
 * that is not simple enough to clip (no ear found) falls back to a fan from its first point.
 */
export function earClip(
  points: readonly (readonly [number, number])[],
): [number, number, number][] {
  const n = points.length;
  if (n < 3) return [];
  const area2 = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % n]!;
    return sum + (p[0] * q[1] - q[0] * p[1]);
  }, 0);
  const sign = area2 >= 0 ? 1 : -1;
  const cross = (
    a: readonly [number, number],
    b: readonly [number, number],
    c: readonly [number, number],
  ): number => sign * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const inside = (
    p: readonly [number, number],
    a: readonly [number, number],
    b: readonly [number, number],
    c: readonly [number, number],
  ): boolean => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const idx = Array.from({ length: n }, (_, i) => i);
  const out: [number, number, number][] = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const [i0, i1, i2] = [
        idx[(k + idx.length - 1) % idx.length]!,
        idx[k]!,
        idx[(k + 1) % idx.length]!,
      ];
      const [a, b, c] = [points[i0]!, points[i1]!, points[i2]!];
      if (cross(a, b, c) <= 1e-9) continue;
      if (idx.some((j) => j !== i0 && j !== i1 && j !== i2 && inside(points[j]!, a, b, c)))
        continue;
      out.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // Degenerate: fan what is left.
      for (let k = 1; k + 1 < idx.length; k++) out.push([idx[0]!, idx[k]!, idx[k + 1]!]);
      return out;
    }
  }
  if (idx.length === 3) out.push([idx[0]!, idx[1]!, idx[2]!]);
  return out;
}
