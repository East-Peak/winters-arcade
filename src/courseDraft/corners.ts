import type { RoadFile } from './types';

/** A corner on the real road: where it is (real lap metres) and how far it turns, degrees, right positive. */
export interface Corner {
  readonly atM: number;
  readonly turnDeg: number;
}

/** A turn of at least this over two 100 m steps is a corner; a long bend stays under it. */
export const CORNER_DEG = 60;

const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

function bearing(a: RoadFile['points'][number], b: RoadFile['points'][number]): number {
  const dy = b.lat - a.lat;
  const dx = (b.lon - a.lon) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

/** The sharp corners of the road, in order, each once. */
export function findCorners(road: RoadFile): Corner[] {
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
  return corners;
}
