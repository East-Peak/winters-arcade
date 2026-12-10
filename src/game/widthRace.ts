import type { Track } from '../track/types';
import { roadWidthAt } from '../track/roadWidth';
import { sampleAt } from '../track/query';
import { GAME } from './config';
import { clamp } from './dynamics';
import type { Rider } from './types';

const MARGIN = GAME.bump.width / 2 + 0.1;
const PITCH = 0.8;

/** Rider centers, with a small curb clearance; physics retains the actual body dimensions. */
export function widthBounds(track: Track, s: number) {
  const edge = roadWidthAt(track, s);
  return { min: edge.left + MARGIN, max: edge.right - MARGIN };
}

/** Preview intersects the corridor, so a file disappears before its curb arrives. */
export function widthLanes(track: Track, s: number, ahead = 0): number[] {
  const local = widthBounds(track, s);
  let { min, max } = local;
  for (let x = 2; x <= ahead; x += 2) {
    const b = widthBounds(track, s + x);
    min = Math.max(min, b.min);
    max = Math.min(max, b.max);
  }
  if (min > max) return [clamp((min + max) / 2, local.min, local.max)];
  const count = Math.max(1, Math.floor((max - min) / PITCH) + 1);
  const center = (min + max) / 2;
  return Array.from({ length: count }, (_, i) => center + (i - (count - 1) / 2) * PITCH);
}

export function widthGrid(track: Track, slot: number): { s: number; d: number } {
  let s = track.course.start.leaderS;
  for (;;) {
    const lanes = widthLanes(track, s);
    if (slot < lanes.length) return { s, d: lanes[slot]! };
    slot -= lanes.length;
    s -= Math.max(GAME.bump.length + 0.1, track.course.start.rowGap);
  }
}

/** Keep a file where possible. A faster rider chooses an open neighboring file to pass. */
export function widthLane(track: Track, me: Rider, riders: readonly Rider[]): number {
  const lanes = widthLanes(track, me.s, Math.max(18, me.v * 2));
  const preferred = lanes.reduce((best, d) =>
    Math.abs(d - me.d) < Math.abs(best - me.d) ? d : best,
  );
  const clear = (lane: number) =>
    !riders.some(
      (o) =>
        o !== me &&
        o.s > me.s - GAME.bump.length &&
        o.s < me.s + 8 &&
        (Math.abs(o.d - lane) < 0.65 ||
          (Math.abs(o.s - me.s) < GAME.bump.length + 1 &&
            o.d > Math.min(me.d, lane) - 0.5 &&
            o.d < Math.max(me.d, lane) + 0.5)),
    );
  const wheel = riders.some(
    (o) => o !== me && o.s > me.s && o.s < me.s + 8 && Math.abs(o.d - me.d) < GAME.bump.width + 0.1,
  );
  if (wheel) {
    const open = lanes.filter(clear).sort((a, b) => Math.abs(a - me.d) - Math.abs(b - me.d));
    if (open.length) return open[0]!;
  }
  return preferred;
}

/** Lateral acceleration on the line actually occupied, not a blanket bonus for road width.
 * Looking ahead supplies braking distance; no rider is credited with an unoccupied outer line. */
export function widthCornerCap(
  track: Track,
  s: number,
  d: number,
  riders: readonly Rider[] = [],
): number {
  let cap = Infinity;
  for (let ahead = 0; ahead <= 40; ahead += 5) {
    const k = sampleAt(track, s + ahead).curvature;
    const b = widthBounds(track, s + ahead);
    // This is a constant-offset line through entry/apex/exit. Until the rider has
    // actually merged, brake before a curb instead of granting a hypothetical line.
    if (d < b.min || d > b.max) cap = Math.min(cap, Math.sqrt(6 * Math.max(0, ahead - 5)));
    if (Math.abs(k) < 1e-5) continue;
    const line = d;
    const radius = Math.max(1, 1 / Math.abs(k) - Math.sign(k) * line);
    cap = Math.min(cap, Math.sqrt(5 * radius + 2 * 3 * ahead));
  }
  for (const other of riders) {
    const gap = other.s - s;
    if (gap > 0 && gap < 40 && Math.abs(other.d - d) < GAME.bump.width)
      cap = Math.min(cap, Math.sqrt(other.v * other.v + 6 * Math.max(0, gap - GAME.bump.length)));
  }
  return cap;
}

type Position = Pick<Rider, 's' | 'd'>;
/** Open rectangle intersection over the entire step, not just its endpoints. */
function swept(a: Position, endA: Position, b: Position, endB: Position): boolean {
  let enter = 0,
    leave = 1;
  for (const [axis, size] of [
    ['s', GAME.bump.length],
    ['d', GAME.bump.width],
  ] as const) {
    const start = a[axis] - b[axis];
    const velocity = endA[axis] - a[axis] - endB[axis] + b[axis];
    const extent = size + 1e-5;
    if (Math.abs(velocity) < 1e-12) {
      if (Math.abs(start) >= extent) return false;
    } else {
      const x = (-extent - start) / velocity,
        y = (extent - start) / velocity;
      enter = Math.max(enter, Math.min(x, y));
      leave = Math.min(leave, Math.max(x, y));
    }
  }
  return enter < leave && leave > 0 && enter < 1;
}

/** Reserve swept paths front first (roster breaks ties). A yielding rider waits in its own
 * footprint until the gap opens; it never jumps sideways or is pushed backward. Unprocessed
 * riders reserve their starting footprint. This conservative reservation prevents chain overlaps. */
export function resolveWidthMotion(
  track: Track,
  before: readonly Rider[],
  wanted: readonly Rider[],
): Rider[] {
  const result = [...before];
  const order = before.map((_, i) => i).sort((a, b) => before[b]!.s - before[a]!.s || a - b);
  for (const i of order) {
    const was = before[i]!;
    let want = wanted[i]!;
    const interpolate = (f: number) => ({
      s: was.s + (want.s - was.s) * f,
      d: was.d + (want.d - was.d) * f,
    });
    const legal = (end: Position) => {
      // Sample a short step conservatively using the validated 0.2 maximum edge slope.
      for (let n = 0; n <= 4; n++) {
        const s = was.s + ((end.s - was.s) * n) / 4,
          d = was.d + ((end.d - was.d) * n) / 4;
        const edges = roadWidthAt(track, s);
        const spare = GAME.bump.width / 2 + Math.abs(end.s - was.s) * 0.025;
        if (d < edges.left + spare || d > edges.right - spare) return false;
      }
      return !before.some((other, j) => {
        if (j === i) return false;
        const laps = Math.round((was.s - other.s) / track.length);
        if (!laps) return swept(was, end, other, result[j]!);
        const shift = laps * track.length;
        return swept(
          was,
          end,
          { s: other.s + shift, d: other.d },
          { s: result[j]!.s + shift, d: result[j]!.d },
        );
      });
    };
    // A blocked sideways bid must not stop an otherwise open forward file.
    if (!legal(want) && legal({ s: want.s, d: was.d })) want = { ...want, d: was.d };
    if (!legal(want) && legal({ s: was.s, d: want.d })) want = { ...want, s: was.s, v: 0 };
    let fraction = 1;
    if (!legal(want)) {
      let lo = 0,
        hi = 1;
      for (let n = 0; n < 20; n++) {
        const mid = (lo + hi) / 2;
        if (legal(interpolate(mid))) lo = mid;
        else hi = mid;
      }
      fraction = lo;
    }
    const position = interpolate(fraction);
    result[i] = { ...want, ...position, v: want.v * fraction, offRoad: false };
  }
  return result;
}
