import type { CoursePoint, TrackSample } from '../track/types';
import type { Corner } from './corners';
import type { RoadFile } from './types';
import { turnGroups } from './conditioning';

interface XY {
  x: number;
  y: number;
}
interface Vertex extends XY {
  m: number;
  ele: number;
}
export interface GeometryPiece {
  readonly realM?: number;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly curvature: number;
  readonly length: number;
}
export interface CompiledGeometry {
  readonly length: number;
  readonly closed: boolean;
  readonly pieces: readonly GeometryPiece[];
}
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: XY, n: number): XY => ({ x: a.x * n, y: a.y * n });
const sub = (a: XY, b: XY): XY => add(a, mul(b, -1));
const norm = (a: XY): number => Math.hypot(a.x, a.y);
const unit = (a: XY): XY => mul(a, 1 / norm(a));
const right = (a: XY): XY => ({ x: a.y, y: -a.x });
const dot = (a: XY, b: XY): number => a.x * b.x + a.y * b.y;
const angle = (a: XY, b: XY): number => {
  const cross = a.x * b.y - a.y * b.x;
  // A reversal has an explicit left turn, independent of signed floating-point zero.
  return dot(a, b) < -0.999999 ? Math.PI : Math.atan2(cross, dot(a, b));
};

function vertices(road: RoadFile, closed: boolean): Vertex[] {
  const points = road.vertices ?? road.points;
  const first = points[0]!;
  const degree = (Math.PI * 6371008.8) / 180;
  const east = degree * Math.cos((first.lat * Math.PI) / 180);
  const out = points.map((p) => ({
    x: (p.lon - first.lon) * east,
    y: (p.lat - first.lat) * degree,
    m: p.m,
    ele: p.ele,
  }));
  if (closed && norm(sub(out[0]!, out.at(-1)!)) < 0.5) out.pop();
  return out;
}

/** Read original vertices, including the loop seam, before any distance sampling. */
export function vertexCorners(road: RoadFile, closed: boolean, conditioned = false): Corner[] {
  const p = vertices(road, closed);
  if (conditioned && closed) {
    const turns = p.map((v, i) =>
      angle(unit(sub(v, p[(i + p.length - 1) % p.length]!)), unit(sub(p[(i + 1) % p.length]!, v))),
    );
    return turnGroups(p, turns, true)
      .filter((g) => Math.abs(g.turn) >= Math.PI / 3)
      .map((g) => ({
        atM: p[g.indices.reduce((a, b) => (Math.abs(turns[a]!) >= Math.abs(turns[b]!) ? a : b))]!.m,
        turnDeg: (-g.turn * 180) / Math.PI,
      }))
      .sort((a, b) => a.atM - b.atM);
  }
  return p.flatMap((v, i) => {
    if (!closed && (i === 0 || i === p.length - 1)) return [];
    const before = p[(i + p.length - 1) % p.length]!;
    const after = p[(i + 1) % p.length]!;
    const turnDeg = (-angle(unit(sub(v, before)), unit(sub(after, v))) * 180) / Math.PI;
    return Math.abs(turnDeg) >= 60 ? [{ atM: v.m, turnDeg }] : [];
  });
}

/**
 * Offset both directions to the right by 4.5 m, then round each vertex locally.
 * A reversal is a 4.5 m semicircle; other corners use up to a 20 m radius,
 * shortened when adjacent vertices leave less room. No circuit closure solver is used.
 * The resulting arc-length coordinate and geometry are scaled together to the real lap length.
 */
export function compileGeometry(
  road: RoadFile,
  closed: boolean,
  length: number,
  conditioned = false,
): CompiledGeometry {
  const p = vertices(road, closed);
  if (
    !closed &&
    (p.length % 2 !== 1 ||
      p.some(
        (v, i) =>
          norm(sub(v, p[p.length - 1 - i]!)) > 0.1 ||
          Math.abs(v.ele - p[p.length - 1 - i]!.ele) > 0.1,
      ))
  ) {
    throw new RangeError('out-and-back must retrace its outbound vertices and elevations');
  }
  const turns = p.map((v, i) => {
    if (!closed && (i === 0 || i === p.length - 1)) return 0;
    return angle(
      unit(sub(v, p[(i + p.length - 1) % p.length]!)),
      unit(sub(p[(i + 1) % p.length]!, v)),
    );
  });
  const groups = conditioned && closed ? turnGroups(p, turns, false) : [];
  const corners = conditioned && closed ? turnGroups(p, turns, true) : [];
  for (const group of corners) {
    const room = groups.find((g) => g.indices.includes(group.indices[0]!))!.available;
    if (
      Math.abs(group.turn) < (170 * Math.PI) / 180 &&
      4.5 * Math.abs(Math.tan(group.turn / 2)) > room / 3
    ) {
      throw new RangeError('not enough room for separated lanes at this corner');
    }
  }
  const hairpin =
    turns.find((turn) => Math.abs(turn) >= (170 * Math.PI) / 180) ??
    corners.find((g) => Math.abs(g.turn) >= (170 * Math.PI) / 180)?.turn;
  const offset = (hairpin === undefined ? 1 : Math.sign(hairpin)) * 4.5;
  const joints = p.map((v, i) => {
    const before = p[(i + p.length - 1) % p.length]!;
    const after = p[(i + 1) % p.length]!;
    const incoming = unit(sub(v, before));
    const outgoing = unit(sub(after, v));
    if (!closed && (i === 0 || i === p.length - 1)) {
      const direction = i === 0 ? outgoing : incoming;
      const at = add(v, mul(right(direction), offset));
      return { start: at, end: at, direction, turn: 0, radius: 0 };
    }
    const turn = angle(incoming, outgoing);
    if (Math.abs(turn) >= (170 * Math.PI) / 180) {
      // Take the arc on the separated lane's side, at most 190 degrees.
      const sweep =
        Math.sign(turn) === Math.sign(offset) ? turn : turn + Math.sign(offset) * 2 * Math.PI;
      return {
        start: add(v, mul(right(incoming), offset)),
        end: add(v, mul(right(outgoing), offset)),
        direction: incoming,
        turn: sweep,
        radius: Math.abs(offset),
      };
    }
    const intersection = add(
      v,
      mul(add(right(incoming), right(outgoing)), offset / (1 + dot(incoming, outgoing))),
    );
    const group = groups.find((g) => g.indices.includes(i));
    const available =
      (group && group.room[group.indices.indexOf(i)]) ??
      Math.min(norm(sub(v, before)), norm(sub(after, v)));
    if (Math.abs(dot(sub(intersection, v), incoming)) > available / 3) {
      throw new RangeError('not enough room for separated lanes at this corner');
    }
    const tangent = Math.tan(Math.abs(turn) / 2);
    const reach = Math.min(norm(sub(v, before)), norm(sub(after, v))) / 4;
    const radius = tangent < 1e-6 ? 20 : Math.min(20, reach / tangent);
    const setback = radius * tangent;
    return {
      start: sub(intersection, mul(incoming, setback)),
      end: add(intersection, mul(outgoing, setback)),
      direction: incoming,
      turn,
      radius,
    };
  });
  const pieces: GeometryPiece[] = [];
  const line = (from: XY, to: XY) => {
    const d = sub(to, from);
    if (norm(d) < 1e-8) return;
    pieces.push({
      x: from.x,
      z: -from.y,
      heading: Math.atan2(d.x, d.y),
      curvature: 0,
      length: norm(d),
    });
  };
  for (const [i, joint] of joints.entries()) {
    if (i) line(joints[i - 1]!.end, joint.start);
    if (Math.abs(joint.turn) > 1e-8)
      pieces.push({
        realM: p[i]!.m,
        x: joint.start.x,
        z: -joint.start.y,
        heading: Math.atan2(joint.direction.x, joint.direction.y),
        curvature: -Math.sign(joint.turn) / joint.radius,
        length: Math.abs(joint.turn) * joint.radius,
      });
  }
  if (closed) line(joints.at(-1)!.end, joints[0]!.start);
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  if (!(total > 0)) throw new RangeError('course geometry needs a positive length');
  const scale = length / total;
  return {
    length,
    closed,
    pieces: pieces.map((piece) => ({
      ...piece,
      x: piece.x * scale,
      z: piece.z * scale,
      length: piece.length * scale,
      curvature: piece.curvature / scale,
    })),
  };
}

/** Exact circular arcs, sampled in game meters; elevation follows the original route. */
export function sampleGeometry(
  geometry: CompiledGeometry,
  road: readonly CoursePoint[],
  step: number,
): TrackSample[] {
  if (!(step > 0) || Math.abs(geometry.length / step - Math.round(geometry.length / step)) > 1e-8)
    throw new RangeError('compiled geometry length must be a multiple of a positive step');
  let index = 0;
  let start = 0;
  let heightIndex = 1;
  const samples: TrackSample[] = [];
  for (let i = 0; i <= Math.round(geometry.length / step); i++) {
    const s = i * step;
    while (index < geometry.pieces.length - 1 && s > start + geometry.pieces[index]!.length) {
      start += geometry.pieces[index++]!.length;
    }
    const piece = geometry.pieces[index]!;
    const d = Math.min(piece.length, s - start);
    const h = piece.heading;
    const k = piece.curvature;
    const heading = h + k * d;
    const x = piece.x + (k ? (Math.cos(h) - Math.cos(heading)) / k : Math.sin(h) * d);
    const z = piece.z - (k ? (Math.sin(heading) - Math.sin(h)) / k : Math.cos(h) * d);
    const realM = (s / geometry.length) * road.at(-1)!.m;
    while (heightIndex < road.length - 1 && realM > road[heightIndex]!.m) heightIndex++;
    const a = road[heightIndex - 1]!;
    const b = road[heightIndex]!;
    const grade = (b.ele - a.ele) / (b.m - a.m);
    samples.push({ s, x, z, y: a.ele + grade * (realM - a.m), heading, curvature: k, grade });
  }
  if (geometry.closed) samples[samples.length - 1] = { ...samples[0]!, s: geometry.length };
  return samples;
}
