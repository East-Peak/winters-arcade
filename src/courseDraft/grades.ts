import type { RoadFile } from './types';

/** Distance over which the road reads as steep, independent of sample spacing. */
export const WINDOW_M = 300;

/** Uphill grade over each full 300 m window starting at a road point. */
export function windows(road: RoadFile): { m: number; grade: number }[] {
  const p = road.points;
  const result: { m: number; grade: number }[] = [];
  let end = 1;
  for (const a of p) {
    const target = a.m + WINDOW_M;
    while (end < p.length && p[end]!.m < target) end++;
    if (end >= p.length) break;
    const b = p[end]!;
    const before = p[end - 1]!;
    const ele =
      b.m === target
        ? b.ele
        : before.ele + (b.ele - before.ele) * ((target - before.m) / (b.m - before.m));
    result.push({ m: a.m, grade: (ele - a.ele) / WINDOW_M });
  }
  return result;
}

/** The steepest uphill 300 m window that lies wholly inside [fromM, toM]; zero if none climbs or none fits. */
export function steepestUphill(road: RoadFile, fromM: number, toM: number): number {
  return Math.max(
    0,
    ...windows(road)
      .filter((w) => w.m >= fromM && w.m + WINDOW_M <= toM)
      .map((w) => w.grade),
  );
}
