import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGpx } from './gpx';
import { conditionRoad, turnGroups } from './conditioning';
import { compileDraft } from './compile';
import { compileGeometry, vertexCorners } from './geometry';
import { distanceM } from './resample';
import { shapeInput } from '../test/courseShapes';
import type { RoadFile } from './types';

const degree = (Math.PI * 6371008.8) / 180;
function roadOf(xy: number[][], geographic = false): RoadFile {
  let m = 0;
  const points = xy.map(([x, y], i) => {
    const p = { lon: geographic ? x! : x! / degree, lat: geographic ? y! : y! / degree, ele: 0 };
    if (i) {
      const [a, b] = xy[i - 1]!;
      m += distanceM({ lon: geographic ? a! : a! / degree, lat: geographic ? b! : b! / degree }, p);
    }
    return { ...p, m };
  });
  return { points, vertices: points, length_m: m, step_m: 5 };
}
// Independent measurements of both polylines, not stored length_m or m anchors.
function measure(before: RoadFile, after: RoadFile) {
  const origin = before.vertices![0]!;
  const project = (road: RoadFile) =>
    road.vertices!.map(
      (p) =>
        [
          (p.lon - origin.lon) * degree * Math.cos((origin.lat * Math.PI) / 180),
          (p.lat - origin.lat) * degree,
        ] as const,
    );
  const a = project(before),
    b = project(after);
  const length = (points: typeof a) =>
    points
      .slice(1)
      .reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);
  const deviation = (from: typeof a, to: typeof a) => {
    let max = 0;
    for (let i = 1; i < from.length; i++) {
      const start = from[i - 1]!,
        end = from[i]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 0.5));
      for (let k = 0; k <= steps; k++) {
        const x = start[0] + ((end[0] - start[0]) * k) / steps;
        const y = start[1] + ((end[1] - start[1]) * k) / steps;
        let nearest = Infinity;
        for (let j = 1; j < to.length; j++) {
          const u = to[j - 1]!,
            v = to[j]!;
          const dx = v[0] - u[0],
            dy = v[1] - u[1];
          const t = Math.max(
            0,
            Math.min(1, ((x - u[0]) * dx + (y - u[1]) * dy) / (dx * dx + dy * dy)),
          );
          nearest = Math.min(nearest, Math.hypot(x - u[0] - t * dx, y - u[1] - t * dy));
        }
        max = Math.max(max, nearest);
      }
    }
    return max;
  };
  return {
    before: length(a),
    after: length(b),
    deviation: Math.max(deviation(a, b), deviation(b, a)),
  };
}

const draft = (road: RoadFile) =>
  compileDraft({
    source: shapeInput('criterium', { length: road.length_m, corners: 4 }).source,
    road,
    hashes: { route: '', course: '' },
  });

describe('criterium conditioning', () => {
  it('uses street lengths instead of 10 m sampling intervals, including the seam', () => {
    const xy = [
      [0, 0],
      [10, 0],
      [100, 0],
      [100, 10],
      [100, 100],
      [90, 100],
      [0, 100],
      [0, 10],
      [0, 0],
    ];
    expect(draft(roadOf(xy)).corners).toHaveLength(4);
  });
  it('counts a split 90 degree corner once', () => {
    const road = roadOf([
      [0, 0],
      [98, 0],
      [100, 2],
      [100, 100],
      [0, 100],
      [0, 0],
    ]);
    expect(draft(road).corners).toHaveLength(4);
  });
  it('still rejects a genuinely cramped corner', () => {
    const road = roadOf([
      [0, 0],
      [10, 0],
      [0.18, 1.91],
      [-20, 30],
      [0, 0],
    ]);
    expect(() => draft(road)).toThrow(/room/);
  });
  it('rejects a split corner when its combined turn lacks room', () => {
    const road = roadOf([
      [0, 0],
      [10, 0],
      [11, 1],
      [11, 11],
      [-40, 11],
      [-40, -40],
      [0, -40],
      [0, 0],
    ]);
    expect(() => draft(road)).toThrow(/room/);
  });
  it.each([
    ['cats-hill-classic', 6],
    ['dash-for-cash', 4],
  ] as const)('counts all corners of %s', (id, count) => {
    const xy = readFileSync(new URL(`./fixtures/conditioning/${id}.txt`, import.meta.url), 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split(' ').map(Number));
    expect(draft(roadOf(xy, true)).corners).toHaveLength(count);
  });
  it('shares room through a gentle opposing approach to a sharp junction', () => {
    const points = parseGpx(
      readFileSync(new URL('../../courses-src/watsonville/route.gpx', import.meta.url), 'utf8'),
    )[0]!.points;
    const road = roadOf(
      points.map((p) => [p.lon, p.lat]),
      true,
    );
    const pieces = draft(road).geometry!.pieces;
    for (let i = 0; i < pieces.length; i++) {
      const a = pieces[i]!,
        b = pieces[(i + 1) % pieces.length]!;
      expect(Math.cos(a.heading + a.curvature * a.length - b.heading)).toBeGreaterThan(0.999);
    }
  });
  it('preserves the lap start and original distance anchors', () => {
    const road = roadOf([
      [50, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [0, 0],
      [50, 0],
    ]);
    const conditioned = conditionRoad(road);
    expect(conditioned.vertices![0]).toEqual(road.vertices![0]);
    expect(conditioned.vertices!.at(-1)!.m).toBe(road.length_m);
  });
  it('does not borrow exit room to hide a cramped entrance', () => {
    const road = roadOf([
      [-6, 0],
      [0, 0],
      [0, 20],
      [-100, 20],
      [-100, -100],
      [-106, -100],
      [-6, 0],
    ]);
    expect(() => draft(road)).toThrow(/room/);
  });
  it('returns corners in lap order', () => {
    const road = roadOf([
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [0, 0],
    ]);
    const distances = draft(road).corners.map((c) => c.realM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });
  it('conditions the closing edge even without a repeated endpoint', () => {
    const road = roadOf([
      [0, 0],
      [10, 0],
      [100, 0],
      [100, 10],
      [100, 100],
      [0, 100],
      [0, 10],
    ]);
    expect(draft(road).corners).toHaveLength(4);
  });
  it('groups the same split corner at every choice of lap seam', () => {
    const loop = [
      [0, 0],
      [98, 0],
      [100, 2],
      [100, 100],
      [0, 100],
    ];
    for (let i = 0; i < loop.length; i++) {
      const rotated = [...loop.slice(i), ...loop.slice(0, i)];
      expect(draft(roadOf([...rotated, rotated[0]!])).corners).toHaveLength(4);
    }
  });
  it('keeps a split hairpin on the outside lane without reversing its joining lines', () => {
    const xy = readFileSync(
      new URL('./fixtures/conditioning/santa-cruz-classic-criterium.txt', import.meta.url),
      'utf8',
    )
      .trim()
      .split('\n')
      .map((line) => line.split(' ').map(Number));
    const pieces = draft(roadOf(xy, true)).geometry!.pieces;
    for (let i = 0; i < pieces.length; i++) {
      const a = pieces[i]!,
        b = pieces[(i + 1) % pieces.length]!;
      expect(Math.cos(a.heading + a.curvature * a.length - b.heading)).toBeGreaterThan(0.999);
    }
  });
  it('joins a split turn across the grouping traversal boundary', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 0, y: 10 },
    ];
    const groups = turnGroups(points, [Math.PI / 4, Math.PI / 4, -Math.PI / 2, -Math.PI / 2], true);
    expect(groups.some((g) => g.indices.includes(0) && g.indices.includes(1))).toBe(true);
  });
  it('interpolates a merged zig distance anchor', () => {
    const xy = readFileSync(
      new URL('./fixtures/conditioning/helen-pool-fourth-of-july-criterium.txt', import.meta.url),
      'utf8',
    )
      .trim()
      .split('\n')
      .map((line) => line.split(' ').map(Number));
    const road = roadOf(xy, true),
      a = road.vertices![34]!,
      b = road.vertices![35]!;
    const merged = conditionRoad(road).vertices!.find(
      (p) => p.lon === (a.lon + b.lon) / 2 && p.lat === (a.lat + b.lat) / 2,
    )!;
    expect(merged.m).toBe((a.m + b.m) / 2);
  });
  it('does not change the legacy geometry entry point', () => {
    const road = roadOf([
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [0, 0],
    ]);
    expect(vertexCorners(road, true)).toHaveLength(4);
    expect(compileGeometry(road, true, 400).length).toBe(400);
  });
  for (const id of [
    'winters-criterium',
    'helen-pool-fourth-of-july-criterium',
    'golden-state-criterium',
    'santa-cruz-classic-criterium',
    'shea-center-criterium',
  ]) {
    it(`compiles ${id}`, () => {
      const xy = readFileSync(new URL(`./fixtures/conditioning/${id}.txt`, import.meta.url), 'utf8')
        .trim()
        .split('\n')
        .map((line) => line.split(' ').map(Number));
      const road = roadOf(xy, true);
      const metrics = measure(road, conditionRoad(road));
      expect(metrics.deviation).toBeLessThanOrEqual(1.5);
      expect(Math.abs(metrics.after / metrics.before - 1)).toBeLessThanOrEqual(0.005);
      const pieces = draft(road).geometry!.pieces;
      for (let i = 0; i < pieces.length; i++) {
        const a = pieces[i]!,
          b = pieces[(i + 1) % pieces.length]!;
        expect(Math.cos(a.heading + a.curvature * a.length - b.heading)).toBeGreaterThan(0.999);
      }
    });
  }
});

it('uses the far exit edge when the adjacent gentle group has one vertex', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 110, y: 0 },
    { x: 210, y: 0 },
    { x: 210, y: 200 },
    { x: 0, y: 200 },
  ];
  const turns = [90, 90, -10, 90, 90, 90].map((d) => (d * Math.PI) / 180);
  const group = turnGroups(points, turns, false).find((g) => g.indices.includes(1))!;
  expect(group.available).toBe(100);
});
