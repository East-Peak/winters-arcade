import { describe, expect, it } from 'vitest';
import type { RoadFile } from './types';
import { findCorners } from './corners';

/** A road from legs of (bearing degrees, steps of 100 m), starting at 37N. */
function roadOf(legs: readonly [number, number][]): RoadFile {
  const points: RoadFile['points'][number][] = [];
  let lat = 37;
  let lon = -122;
  let m = 0;
  points.push({ lat, lon, m, ele: 100 });
  for (const [bearing, steps] of legs) {
    for (let i = 0; i < steps; i++) {
      const rad = (bearing * Math.PI) / 180;
      lat += (Math.cos(rad) * 100) / 111195;
      lon += (Math.sin(rad) * 100) / (111195 * Math.cos((lat * Math.PI) / 180));
      m += 100;
      points.push({ lat, lon, m, ele: 100 });
    }
  }
  return { length_m: m, step_m: 100, points };
}

describe('findCorners', () => {
  it('finds nothing on a straight road', () => {
    expect(findCorners(roadOf([[0, 10]]))).toEqual([]);
  });

  it('finds a right-angle corner once, at the point the road turns, signed right', () => {
    const corners = findCorners(
      roadOf([
        [0, 4],
        [90, 6],
      ]),
    );
    expect(corners).toHaveLength(1);
    expect(corners[0]!.atM).toBe(400);
    expect(corners[0]!.turnDeg).toBeCloseTo(90, 0);
  });

  it('signs a left turn negative', () => {
    expect(
      findCorners(
        roadOf([
          [0, 4],
          [270, 6],
        ]),
      )[0]!.turnDeg,
    ).toBeCloseTo(-90, 0);
  });

  it('ignores a long bend that never turns sharply', () => {
    const bend: [number, number][] = Array.from(
      { length: 12 },
      (_, i) => [i * 15, 1] as [number, number],
    );
    expect(findCorners(roadOf(bend))).toEqual([]);
  });

  it('keeps two corners apart', () => {
    const corners = findCorners(
      roadOf([
        [0, 4],
        [90, 6],
        [180, 6],
      ]),
    );
    expect(corners.map((c) => c.atM)).toEqual([400, 1000]);
  });
});
