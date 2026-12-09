import { haversineM, makeRoute } from '../courseSheet/geo';
import type { Elevated } from './route';
import type { RecordedPoint } from './recording';

export interface Lap {
  start: number;
  end: number;
  lengthM: number;
}
export function dropStops<T extends RecordedPoint>(points: readonly T[]): T[] {
  const out: T[] = [];
  for (const p of points) if (!out.length || haversineM(out.at(-1)!, p) > 0.5) out.push(p);
  return out;
}

/** Count nearby, same-direction returns, then use the modal distance as the lap period. */
export function findLaps(points: readonly RecordedPoint[]): Lap[] {
  const { cum, length } = makeRoute(points);
  const whole = [{ start: 0, end: points.length - 1, lengthM: length }];
  const scale = Math.cos((points[0]!.lat * Math.PI) / 180);
  const xy = points.map((p) => [p.lon * 111195 * scale, p.lat * 111195] as const);
  const grid = new Map<string, number>();
  const returns: { start: number; end: number; period: number }[] = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y] = xy[i]!;
    const gx = Math.floor(x / 12),
      gy = Math.floor(y / 12);
    let best: number | undefined;
    let distance = 12;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const j = grid.get(`${gx + dx},${gy + dy}`);
        if (j === undefined || cum[i]! - cum[j]! < 300) continue;
        const d = haversineM(points[i]!, points[j]!);
        const a = xy[Math.min(j + 2, points.length - 1)]!;
        const b = xy[Math.min(i + 2, points.length - 1)]!;
        const prev = xy[Math.max(0, i - 2)]!;
        const vx = i + 2 < points.length ? b[0] - x : x - prev[0];
        const vy = i + 2 < points.length ? b[1] - y : y - prev[1];
        const ux = a[0] - xy[j]![0],
          uy = a[1] - xy[j]![1];
        if (d < distance && ux * vx + uy * vy > 0.5 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) {
          best = j;
          distance = d;
        }
      }
    if (best !== undefined) returns.push({ start: best, end: i, period: cum[i]! - cum[best]! });
    grid.set(`${gx},${gy}`, i);
  }
  const bins = new Map<number, number>();
  for (const r of returns) {
    const bin = Math.round(r.period / 20);
    bins.set(bin, (bins.get(bin) ?? 0) + 1);
  }
  const mode = [...bins].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (!mode || mode[1] < 5) return whole;
  const matches = returns.filter((r) => Math.abs(r.period - mode[0] * 20) < 30);
  const periods = matches.map((r) => r.period).sort((a, b) => a - b);
  const period = periods[Math.floor(periods.length / 2)]!;
  let anchor = matches.reduce((a, b) => (a.start < b.start ? a : b)).start;
  // A grid cell retains its latest sample, which can move the first return a few
  // samples past the start. Recover the earliest precise return near that anchor.
  for (let j = 0; j < anchor; j++) {
    if (cum[anchor]! - cum[j]! > 30) continue;
    const found = points.some(
      (p, i) =>
        cum[i]! - cum[j]! >= period * 0.95 &&
        cum[i]! - cum[j]! <= period * 1.05 &&
        haversineM(points[j]!, p) < 3,
    );
    if (found) {
      anchor = j;
      break;
    }
  }
  const boundaries = [anchor];
  let previous = anchor;
  while (cum[previous]! + period * 0.85 <= length) {
    let best: number | undefined;
    let distance = 15;
    for (let i = previous + 1; i < points.length; i++) {
      const delta = cum[i]! - cum[previous]!;
      if (delta < period * 0.85) continue;
      if (delta > period * 1.15) break;
      const d = haversineM(points[anchor]!, points[i]!);
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
    if (best === undefined) break;
    boundaries.push(best);
    previous = best;
  }
  if (boundaries.length < 3) return whole;
  return boundaries
    .slice(1)
    .map((end, i) => ({ start: boundaries[i]!, end, lengthM: cum[end]! - cum[boundaries[i]!]! }));
}

/** Light neighbor smoothing; no vertex moves more than 0.75 m, including real corners. */
export function cleanLine(points: readonly Elevated[]): Elevated[] {
  const smooth = points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return p;
    const a = points[i - 1]!,
      b = points[i + 1]!;
    const target = { lat: (a.lat + 2 * p.lat + b.lat) / 4, lon: (a.lon + 2 * p.lon + b.lon) / 4 };
    const weight = Math.min(1, 0.75 / (haversineM(p, target) || 1));
    return {
      ...p,
      lat: p.lat + (target.lat - p.lat) * weight,
      lon: p.lon + (target.lon - p.lon) * weight,
    };
  });
  const reduced = simplify(smooth);
  // Retain simplified vertices (especially corners), subdividing edges to at most 10 m.
  const out: Elevated[] = [reduced[0]!];
  for (let i = 1; i < reduced.length; i++) {
    const a = reduced[i - 1]!,
      b = reduced[i]!;
    const n = Math.max(1, Math.ceil(haversineM(a, b) / 10));
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      out.push({
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        ele: a.ele + (b.ele - a.ele) * t,
      });
    }
  }
  return out;
}

export function direction(
  points: readonly RecordedPoint[],
): 'clockwise' | 'counter-clockwise' | 'not applicable' {
  const origin = points[0]!;
  let area = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!;
    area +=
      (a.lon - origin.lon) * (b.lat - origin.lat) - (b.lon - origin.lon) * (a.lat - origin.lat);
  }
  return Math.abs(area) < 1e-12 ? 'not applicable' : area > 0 ? 'counter-clockwise' : 'clockwise';
}

/** Iterative simplification: at most 0.6 m lateral error and 0.25 m height error. */
function simplify(points: readonly Elevated[]): Elevated[] {
  const keep = new Set([0, points.length - 1]);
  const pending = [[0, points.length - 1]];
  const scale = Math.cos((points[0]!.lat * Math.PI) / 180);
  let work = 0;
  while (pending.length) {
    const [start, end] = pending.pop()!;
    const a = points[start!]!,
      b = points[end!]!;
    const dx = (b.lon - a.lon) * scale * 111195,
      dy = (b.lat - a.lat) * 111195;
    let farthest = -1,
      error = 1;
    for (let i = start! + 1; i < end!; i++) {
      if (++work > 10_000_000) throw new Error('recording geometry is too complex to simplify');
      const p = points[i]!;
      const x = (p.lon - a.lon) * scale * 111195,
        y = (p.lat - a.lat) * 111195;
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      const deviation = Math.max(
        Math.hypot(x - t * dx, y - t * dy) / 0.6,
        Math.abs(p.ele - (a.ele + t * (b.ele - a.ele))) / 0.25,
      );
      if (deviation > error) {
        error = deviation;
        farthest = i;
      }
    }
    if (farthest >= 0) {
      keep.add(farthest);
      pending.push([start!, farthest], [farthest, end!]);
    }
  }
  return [...keep].sort((a, b) => a - b).map((i) => points[i]!);
}

/** Densify before return detection so different recording sample phases can match. */
export function detectionSamples(points: readonly RecordedPoint[]): RecordedPoint[] {
  const out: RecordedPoint[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!;
    const count = Math.max(1, Math.ceil(haversineM(a, b) / 5));
    if (out.length + count > 1_000_000)
      throw new Error('recording exceeds the detection sample limit');
    for (let j = 1; j < count; j++) {
      const t = j / count;
      const p = { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
      out.push(
        a.ele !== undefined && b.ele !== undefined ? { ...p, ele: a.ele + (b.ele - a.ele) * t } : p,
      );
    }
    out.push(b);
  }
  return out;
}

/** Coordinate-wise median; even-sized sets average the central pair. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2
  );
}

/** Align nearby seams against a shared lap, then sample equal distance fractions. */
export function medianLap(points: readonly RecordedPoint[], laps: readonly Lap[]): RecordedPoint[] {
  const routes = laps.map((lap) => makeRoute(points.slice(lap.start, lap.end + 1)));
  const sample = (route: ReturnType<typeof makeRoute>, distance: number): RecordedPoint => {
    distance = ((distance % route.length) + route.length) % route.length;
    let lo = 0,
      hi = route.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (route.cum[mid]! <= distance) lo = mid;
      else hi = mid;
    }
    const a = route.pts[lo]! as RecordedPoint,
      b = route.pts[hi]! as RecordedPoint;
    const t = (distance - route.cum[lo]!) / (route.cum[hi]! - route.cum[lo]! || 1);
    return {
      lat: a.lat + (b.lat - a.lat) * t,
      lon: a.lon + (b.lon - a.lon) * t,
      ele: (a.ele ?? 0) + ((b.ele ?? 0) - (a.ele ?? 0)) * t,
    };
  };
  // Detection anchors can differ by several meters under GPS scatter. A bounded
  // phase search matches the whole lap, not one noisy point near the start.
  const reference = routes[Math.floor(routes.length / 2)]!;
  const anchors = Array.from({ length: 64 }, (_, i) =>
    sample(reference, (reference.length * i) / 64),
  );
  const shifts = routes.map((route) => {
    let best = 0,
      error = Infinity;
    for (let shift = -15; shift <= 15; shift += 0.5) {
      const score = anchors.reduce(
        (sum, p, i) => sum + haversineM(p, sample(route, (route.length * i) / 64 + shift)) ** 2,
        0,
      );
      if (score < error) {
        error = score;
        best = shift;
      }
    }
    return best;
  });
  const count = Math.max(2, Math.ceil(median(laps.map((lap) => lap.lengthM))));
  return Array.from({ length: count + 1 }, (_, i) => {
    const samples = routes.map((route, j) =>
      sample(route, (route.length * (i % count)) / count + shifts[j]!),
    );
    return {
      lat: median(samples.map((p) => p.lat)),
      lon: median(samples.map((p) => p.lon)),
      ele: median(samples.map((p) => p.ele!)),
    };
  });
}
