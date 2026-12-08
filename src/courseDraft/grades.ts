import type { RoadFile } from './types';

/** A road reads as steep over this run: three 100 m steps. */
export const WINDOW_STEPS = 3;

/** Uphill grade (rise over run) over each 300 m window that starts at a road point, with where it starts. */
export function windows(road: RoadFile): { m: number; grade: number }[] {
  const p = road.points;
  return p.slice(0, Math.max(0, p.length - WINDOW_STEPS)).map((a, i) => {
    const b = p[i + WINDOW_STEPS] as (typeof p)[number];
    return { m: a.m, grade: (b.ele - a.ele) / (b.m - a.m) };
  });
}

/** The steepest uphill 300 m window that lies wholly inside [fromM, toM]; zero if none climbs or none fits. */
export function steepestUphill(road: RoadFile, fromM: number, toM: number): number {
  const reach = WINDOW_STEPS * road.step_m;
  return Math.max(
    0,
    ...windows(road)
      .filter((w) => w.m >= fromM && w.m + reach <= toM)
      .map((w) => w.grade),
  );
}
