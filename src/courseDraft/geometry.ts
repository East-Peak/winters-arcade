import { gameToReal } from './mapping';
import type { CoursePoint, TrackSample, SectorConfig } from '../track/types';
import type { Corner } from './corners';
import type { RoadFile } from './types';
import { turnGroups } from './conditioning';
import { wrapAngle } from '../track/geometry';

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

/** Merge a small bevel into its street-line intersection, bounded by the road corridor. */
function fitStreetVertices(input: Vertex[], offset: number): Vertex[] {
  const p = input.map((v) => ({ ...v }));
  const segmentDistance = (v: XY, a: XY, b: XY) => {
    const edge = sub(b, a);
    const t = Math.max(0, Math.min(1, dot(sub(v, a), edge) / dot(edge, edge)));
    return norm(sub(v, add(a, mul(edge, t))));
  };
  for (let pass = 0; pass < input.length; pass++) {
    let merged = false;
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1]!,
        b = p[i]!,
        c = p[i + 1]!,
        d = p[(i + 2) % p.length]!;
      const incoming = unit(sub(b, a)),
        middle = unit(sub(c, b)),
        outgoing = unit(sub(d, c));
      const turnA = angle(incoming, middle),
        turnB = angle(middle, outgoing);
      if (turnA * turnB <= 0 || Math.abs(turnA + turnB) >= (170 * Math.PI) / 180) continue;
      const cross = incoming.x * outgoing.y - incoming.y * outgoing.x;
      if (Math.abs(cross) < 1e-8) continue;
      const delta = sub(c, b);
      const intersection = add(
        b,
        mul(incoming, (delta.x * outgoing.y - delta.y * outgoing.x) / cross),
      );
      if (
        segmentDistance(intersection, b, c) > 1.5 ||
        segmentDistance(b, a, intersection) > 1.5 ||
        segmentDistance(c, intersection, d) > 1.5
      )
        continue;
      // Repeated bevel merges must stay within the road half-width, not accumulate 1.5m per merge.
      const first = input.findIndex((v) => v.m === a.m);
      const last = input.findIndex((v) => v.m === d.m);
      const chain = [input[first]!];
      for (let k = (first + 1) % input.length; ; k = (k + 1) % input.length) {
        chain.push(input[k]!);
        if (k === last) break;
      }
      const candidate = [a, intersection, d];
      const within = (from: XY[], to: XY[]) =>
        from.slice(1).every((end, index) => {
          const start = from[index]!;
          const steps = Math.max(1, Math.ceil(norm(sub(end, start)) / 0.1));
          for (let k = 0; k <= steps; k++) {
            const point = add(start, mul(sub(end, start), k / steps));
            if (Math.min(...to.slice(1).map((v, j) => segmentDistance(point, to[j]!, v))) > 3.45)
              return false;
          }
          return true;
        });
      if (!within(chain, candidate) || !within(candidate, chain)) continue;
      p.splice(i, 2, { ...(Math.abs(turnA) >= Math.abs(turnB) ? b : c), ...intersection });
      merged = true;
      break;
    }
    if (!merged) break;
  }
  // Opposing turns on a short connector need room for both tangent setbacks.
  // Move its endpoints along that connector, at most 1.5 m each; never reroute a street.
  const original = p.map((v) => ({ ...v }));
  for (let pass = 0; pass < 20; pass++) {
    let changed = false;
    for (let i = 0; i < p.length; i++) {
      const j = (i + 1) % p.length;
      const a = p[(i + p.length - 1) % p.length]!,
        b = p[i]!,
        c = p[j]!,
        d = p[(j + 1) % p.length]!;
      const edge = unit(sub(c, b));
      const ta = angle(unit(sub(b, a)), edge),
        tb = angle(edge, unit(sub(d, c)));
      if (ta * tb >= 0 || Math.max(Math.abs(ta), Math.abs(tb)) >= (170 * Math.PI) / 180) continue;
      const need = 4.5 * (Math.abs(Math.tan(ta / 2)) + Math.abs(Math.tan(tb / 2)));
      const room = norm(sub(c, b)) + offset * (Math.tan(ta / 2) + Math.tan(tb / 2));
      const shift = Math.max(0, (need - room + 0.01) / 2);
      if (shift < 0.001) continue;
      const left = sub(b, mul(edge, shift)),
        rightPoint = add(c, mul(edge, shift));
      if (norm(sub(left, original[i]!)) > 1.5 || norm(sub(rightPoint, original[j]!)) > 1.5)
        continue;
      Object.assign(b, left);
      Object.assign(c, rightPoint);
      changed = true;
    }
    if (!changed) break;
  }
  return p;
}

function laneOffset(p: Vertex[]): number {
  const turns = p.map((v, i) =>
    angle(unit(sub(v, p[(i + p.length - 1) % p.length]!)), unit(sub(p[(i + 1) % p.length]!, v))),
  );
  const hairpin =
    turns.find((t) => Math.abs(t) >= (170 * Math.PI) / 180) ??
    turnGroups(p, turns, true).find((g) => Math.abs(g.turn) >= (170 * Math.PI) / 180)?.turn;
  return (hairpin === undefined ? 1 : Math.sign(hairpin)) * 4.5;
}

/** Read original vertices, including the loop seam, before any distance sampling. */
export function vertexCorners(road: RoadFile, closed: boolean, conditioned = false): Corner[] {
  const raw = vertices(road, closed);
  const p = conditioned && closed ? fitStreetVertices(raw, laneOffset(raw)) : raw;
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
function compileGeometryInternal(
  road: RoadFile,
  closed: boolean,
  length: number,
  conditioned = false,
  repair = false,
  mapScale = 1,
): CompiledGeometry {
  const raw = vertices(road, closed);
  const p = repair && closed ? fitStreetVertices(raw, laneOffset(raw)) : raw;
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
  const offset =
    conditioned && closed
      ? laneOffset(raw)
      : (hairpin === undefined ? 1 : Math.sign(hairpin)) * 4.5;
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
  if (repair && closed) {
    const minimumRadius = 4.5 / mapScale;
    const corridor = 3.5 / mapScale;
    const tangents = joints.map((j) =>
      Math.abs(j.turn) < (170 * Math.PI) / 180 ? Math.tan(Math.abs(j.turn) / 2) : 0,
    );
    const centers = joints.map((j, i) => add(j.start, mul(j.direction, j.radius * tangents[i]!)));
    const radii = joints.map((j, i) =>
      tangents[i]! > 1e-8 ? corridor / (1 - Math.cos(j.turn / 2)) : j.radius,
    );
    if (radii.some((r, i) => tangents[i]! > 1e-8 && r < minimumRadius))
      throw new RangeError('corner cannot fit a rideable radius within the road width');
    const limits = [...radii];
    const room = joints.map((j, i) => {
      const next = (i + 1) % joints.length;
      const end = tangents[i] ? centers[i]! : j.end;
      return dot(sub(centers[next]!, end), unit(sub(p[next]!, p[i]!)));
    });
    // Reserve a rideable minimum at both ends, then share remaining tangent room.
    for (let pass = 0; pass < 100; pass++) {
      let changed = false;
      for (let i = 0; i < joints.length; i++) {
        const j = (i + 1) % joints.length;
        const a = tangents[i]!,
          b = tangents[j]!;
        const used = radii[i]! * a + radii[j]! * b;
        if (used <= room[i]! + 1e-9) continue;
        const minimum = minimumRadius * (a + b);
        if (minimum > room[i]! + 1e-8)
          throw new RangeError(`corner fit lacks room at vertex ${i}: ${room[i]} < ${minimum}`);
        const factor = (room[i]! - minimum) / (used - minimum);
        if (a) radii[i] = minimumRadius + (radii[i]! - minimumRadius) * factor;
        if (b) radii[j] = minimumRadius + (radii[j]! - minimumRadius) * factor;
        changed = true;
      }
      if (!changed) break;
    }
    // A later neighbor reduction can release room. Fill that slack so each corner is
    // maximal with its neighbors fixed, rather than leaving an arbitrary quarter-edge arc.
    for (let i = 0; i < joints.length; i++) {
      if (!tangents[i]) continue;
      const previous = (i + joints.length - 1) % joints.length;
      const next = (i + 1) % joints.length;
      radii[i] = Math.min(
        limits[i]!,
        (room[previous]! - radii[previous]! * tangents[previous]!) / tangents[i]!,
        (room[i]! - radii[next]! * tangents[next]!) / tangents[i]!,
      );
    }
    joints.forEach((j, i) => {
      if (!tangents[i]) return;
      j.radius = radii[i]!;
      j.start = sub(centers[i]!, mul(j.direction, j.radius * tangents[i]!));
      j.end = add(
        centers[i]!,
        mul(unit(sub(p[(i + 1) % p.length]!, p[i]!)), j.radius * tangents[i]!),
      );
    });
  }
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
  // The route seam is a surveyed vertex, rarely perfectly straight. Its sliver of turn becomes an
  // arc that begins before the seam, which would make game meter 0 the arc's start while the
  // sectors count from the seam. Split that arc at the seam so meter 0 is the seam itself.
  const seam = pieces[0];
  if (closed && seam?.realM === p[0]!.m) {
    const before = seam.length / 2;
    const k = seam.curvature;
    const heading = seam.heading + k * before;
    const { realM, ...head } = seam;
    pieces[0] = {
      realM,
      x: seam.x + (Math.cos(seam.heading) - Math.cos(heading)) / k,
      z: seam.z - (Math.sin(heading) - Math.sin(seam.heading)) / k,
      heading,
      curvature: k,
      length: seam.length - before,
    };
    pieces.push({ ...head, length: before });
  }
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  if (!(total > 0)) throw new RangeError('course geometry needs a positive length');
  const scale = conditioned ? 1 : length / total;
  return {
    length: conditioned ? total : length,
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

/** Preserve the established map scale; let the lap length record the local repair. */
export function compileGeometry(
  road: RoadFile,
  closed: boolean,
  length: number,
  conditioned = false,
): CompiledGeometry {
  if (!conditioned) return compileGeometryInternal(road, closed, length);
  const reference = compileGeometryInternal(road, closed, length, true, false);
  const scale = length / reference.length;
  const fitted = compileGeometryInternal(road, closed, length, true, true, scale);
  return {
    ...fitted,
    length: fitted.length * scale,
    pieces: fitted.pieces.map((piece) => ({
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
  sectors?: readonly SectorConfig[],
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
    const rawHeading = h + k * d;
    const previous = samples.at(-1)?.heading ?? rawHeading;
    const heading = previous + wrapAngle(rawHeading - previous);
    const x = piece.x + (k ? (Math.cos(h) - Math.cos(heading)) / k : Math.sin(h) * d);
    const z = piece.z - (k ? (Math.sin(heading) - Math.sin(h)) / k : Math.cos(h) * d);
    const realM = sectors ? gameToReal(sectors, s) : (s / geometry.length) * road.at(-1)!.m;
    while (heightIndex < road.length - 1 && realM > road[heightIndex]!.m) heightIndex++;
    const a = road[heightIndex - 1]!;
    const b = road[heightIndex]!;
    const grade = (b.ele - a.ele) / (b.m - a.m);
    samples.push({ s, x, z, y: a.ele + grade * (realM - a.m), heading, curvature: k, grade });
  }
  if (geometry.closed) {
    const last = samples.at(-1)!;
    samples[samples.length - 1] = {
      ...samples[0]!,
      s: geometry.length,
      heading: last.heading + wrapAngle(samples[0]!.heading - last.heading),
    };
  }
  return samples;
}
