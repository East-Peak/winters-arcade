import type { RoadFile } from './types';

/** A corner on the real road: where it is (real lap metres) and how far it turns, degrees, right positive. */
export interface Corner {
  readonly atM: number;
  readonly turnDeg: number;
}

/** A turn of at least this over two 100 m steps is a corner; a long bend stays under it. */
export const CORNER_DEG = 60;

/** A marked junction with less turn than this within reach is a mistake in the mark, not a corner. */
const JUNCTION_MIN_DEG = 20;

const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

function bearing(a: RoadFile['points'][number], b: RoadFile['points'][number]): number {
  const dy = b.lat - a.lat;
  const dx = (b.lon - a.lon) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

/** A marked junction counts when the finder has no corner within this of it, and takes the sharpest turn within it. */
const JUNCTION_REACH_M = 200;

/**
 * The corners of the road, in order, each once: the sharp turns the finder sees, and a corner at
 * each marked junction (real lap metres) whatever its angle, so a turn that measures only 49
 * degrees at 100 m steps still counts. A gentle bend with no mark is never a corner.
 */
export function findCorners(road: RoadFile, junctionsM: readonly number[] = []): Corner[] {
  const p = road.points;
  const heading = p.slice(1).map((pt, i) => bearing(p[i] as (typeof p)[number], pt));
  // turn[i] is the change of heading at point i + 1; a window is two turns in a row (200 m).
  const turn = heading.slice(1).map((h, i) => wrap(h - (heading[i] as number)));
  const window = turn.slice(1).map((t, i) => (turn[i] as number) + t);
  const corners: Corner[] = [];
  let i = 0;
  while (i < window.length) {
    if (Math.abs(window[i] as number) < CORNER_DEG) {
      i++;
      continue;
    }
    let peak = i;
    let j = i;
    while (j < window.length && Math.abs(window[j] as number) >= CORNER_DEG) {
      if (Math.abs(window[j] as number) > Math.abs(window[peak] as number)) peak = j;
      j++;
    }
    corners.push({ atM: (p[peak + 2] as (typeof p)[number]).m, turnDeg: window[peak] as number });
    i = j;
  }
  for (const mark of junctionsM) {
    if (corners.some((c) => Math.abs(c.atM - mark) <= JUNCTION_REACH_M)) continue;
    let best = -1;
    window.forEach((w, k) => {
      const at = (p[k + 2] as (typeof p)[number]).m;
      if (Math.abs(at - mark) > JUNCTION_REACH_M) return;
      // Equal turns (a single vertex shows in two windows) go to the earlier, to within rounding.
      if (best < 0 || Math.abs(w) > Math.abs(window[best] as number) + 0.5) best = k;
    });
    if (best >= 0 && Math.abs(window[best] as number) >= JUNCTION_MIN_DEG) {
      corners.push({
        atM: (p[best + 2] as (typeof p)[number]).m,
        turnDeg: window[best] as number,
      });
    }
  }
  corners.sort((a, b) => a.atM - b.atM);
  return corners;
}
