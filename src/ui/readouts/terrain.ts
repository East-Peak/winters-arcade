/** Road-ahead maths: the next stretch of road as a banded area chart, and the course progress line. */
import { gradeBand, type GradeBand, type RoadAhead } from '../../game/situation';

/** How far ahead the chart looks, metres, and how many band slices it is cut into. */
export const ROAD_SPAN = 400;
export const SLICES = 40;
/** A flat road is drawn against at least this much height, so it looks flat. */
export const MIN_RANGE = 6;
/** The chart is redrawn once the rider has moved this far since the last redraw. */
export const REDRAW_M = 5;

/** Gradient bands as the chart paints them (flat is the paper colour at 70%). */
export const BAND_COLOURS: Readonly<Record<GradeBand, string>> = {
  down: '#7db8f5',
  flat: 'rgba(255, 246, 221, 0.7)',
  rolling: '#f7c81e',
  climb: '#f08a1c',
  steep: '#ff3d6e',
};

export interface ChartFrame {
  /** Percent from the top where the highest point sits, and where the lowest does. */
  readonly top: number;
  readonly bottom: number;
}

export function scaleRoad(min: number, max: number): { lo: number; hi: number } {
  if (max - min >= MIN_RANGE) return { lo: min, hi: max };
  const mid = (min + max) / 2;
  return { lo: mid - MIN_RANGE / 2, hi: mid + MIN_RANGE / 2 };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Height of each point as a percent down the chart. */
export function roadYs(road: RoadAhead, frame: ChartFrame): number[] {
  const { lo, hi } = scaleRoad(road.min, road.max);
  return road.points.map((p) =>
    round1(frame.bottom - ((p.rise - lo) / (hi - lo)) * (frame.bottom - frame.top)),
  );
}

/** The ridge line as SVG `points`, x spread over the window. */
export function ridgePoints(road: RoadAhead, ys: readonly number[]): string {
  return road.points.map((p, i) => `${round1(markX(p.ahead))},${ys[i] ?? 0}`).join(' ');
}

/** One band slice: from the average height of its two ends down to the floor. */
export function sliceRect(ys: readonly number[], i: number): { y: number; height: number } {
  const y = round1(((ys[i] ?? 0) + (ys[i + 1] ?? ys[i] ?? 0)) / 2);
  return { y, height: round1(100 - y) };
}

/** Metres ahead → percent across the chart, clamped to the window. */
export function markX(ahead: number): number {
  return (Math.min(Math.max(ahead, 0), ROAD_SPAN) / ROAD_SPAN) * 100;
}

/** Line height at `ahead` metres, interpolated between the evenly spaced points. */
export function yAtAhead(ys: readonly number[], ahead: number, span: number): number {
  if (ys.length === 0) return 55;
  const f = (Math.min(Math.max(ahead, 0), span) / span) * (ys.length - 1);
  const i = Math.min(Math.floor(f), ys.length - 2);
  if (i < 0) return ys[0] as number;
  const a = ys[i] as number;
  const b = ys[i + 1] as number;
  return a + (b - a) * (f - i);
}

export function shouldRedraw(lastS: number | null, s: number): boolean {
  if (!Number.isFinite(s)) return false;
  return lastS === null || Math.abs(s - lastS) >= REDRAW_M;
}

export function progressFraction(s: number, length: number): number {
  if (!Number.isFinite(s) || !(length > 0)) return 0;
  return Math.min(1, Math.max(0, s / length));
}

/** A slice that starts at or beyond the end of the course has no road under it. */
export function sliceLive(s: number, i: number, length: number): boolean {
  return s + (i * ROAD_SPAN) / SLICES < length;
}

/** The band of a slice, from the gradient across it (its midpoint), not the one at its start. */
export function sliceBand(points: RoadAhead['points'], i: number): GradeBand {
  const a = points[i];
  const b = points[i + 1];
  if (!a) return 'flat';
  if (!b || b.ahead <= a.ahead) return a.band;
  return gradeBand((b.rise - a.rise) / (b.ahead - a.ahead));
}
