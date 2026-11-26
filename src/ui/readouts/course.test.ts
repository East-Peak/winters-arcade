import { describe, expect, it } from 'vitest';
import profile from '../../data/course-profile.json';
import { loadSliceTrack } from '../../track';
import {
  fitOutline,
  gameToRealMetres,
  loopLength,
  pointAtRealMetres,
  sliceSegment,
  toPoints,
} from './course';

const sectors = [
  { gameStart: 0, gameEnd: 100, realStartM: 1000, realEndM: 1200 },
  { gameStart: 100, gameEnd: 300, realStartM: 1200, realEndM: 2000 },
];

describe('gameToRealMetres', () => {
  it('is linear within a sector', () => {
    expect(gameToRealMetres(sectors, 50)).toBe(1100);
    expect(gameToRealMetres(sectors, 200)).toBe(1600);
  });
  it('is exact at the boundaries', () => {
    expect(gameToRealMetres(sectors, 0)).toBe(1000);
    expect(gameToRealMetres(sectors, 100)).toBe(1200);
    expect(gameToRealMetres(sectors, 300)).toBe(2000);
  });
  it('clamps outside the track', () => {
    expect(gameToRealMetres(sectors, -20)).toBe(1000);
    expect(gameToRealMetres(sectors, 999)).toBe(2000);
  });
});

// A square loop of 4 sides, 100 m each (0.00089932 degrees at the equator), points every
// 100 m, the last point not repeating the first.
const D = 0.00089932;
const square = [
  { lat: 0, lon: 0, m: 0 },
  { lat: 0, lon: D, m: 100 },
  { lat: D, lon: D, m: 200 },
  { lat: D, lon: 0, m: 300 },
];

describe('loop helpers', () => {
  it('loopLength closes the gap from the last point back to the first', () => {
    expect(loopLength(square)).toBeGreaterThan(399);
    expect(loopLength(square)).toBeLessThan(401);
  });

  it('loopLength does not double-count a repeated start point', () => {
    const closed = [...square, { lat: 0, lon: 0, m: 400 }];
    expect(loopLength(closed)).toBeCloseTo(400, 6);
  });

  it('pointAtRealMetres interpolates and wraps past the end', () => {
    const pts = toPoints(square);
    const L = loopLength(square);
    const mid = pointAtRealMetres(square, pts, 50);
    expect(mid.x).toBeCloseTo((pts[0]!.x + pts[1]!.x) / 2, 6);
    const wrapped = pointAtRealMetres(square, pts, L + 50);
    expect(wrapped.x).toBeCloseTo(mid.x, 6);
    const back = pointAtRealMetres(square, pts, 350);
    expect(back.n).toBeCloseTo((pts[3]!.n + pts[0]!.n) / 2, 3);
  });
});

describe('fitOutline', () => {
  const box = { size: 100, pad: 10 };

  it('fits inside the padded box with aspect preserved, centred, north up', () => {
    const wide = [
      { x: 0, n: 0 },
      { x: 400, n: 0 },
      { x: 400, n: 100 },
      { x: 0, n: 100 },
    ];
    const fit = fitOutline(wide, box);
    const xs = fit.points.map((p) => p.x);
    const ys = fit.points.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(10, 6);
    expect(Math.max(...xs)).toBeCloseTo(90, 6);
    // 400:100 aspect -> 80 x 20, centred vertically
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(20, 6);
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(50, 6);
    // north (n=100) is higher on screen (smaller y) than south
    expect(fit.points[2]!.y).toBeLessThan(fit.points[1]!.y);
  });

  it('handles a single point or all-equal points without NaN', () => {
    const fit = fitOutline([{ x: 5, n: 5 }], box);
    expect(fit.points[0]).toEqual({ x: 50, y: 50 });
    expect(fitOutline([], box).points).toEqual([]);
  });
});

describe('sliceSegment', () => {
  const pts = toPoints(square);
  const L = loopLength(square);

  it('returns the exact start, the interior vertices and the exact end', () => {
    const seg = sliceSegment(square, pts, 50, 250);
    expect(seg).toHaveLength(4); // start, vertex@100, vertex@200, end
    expect(seg[1]).toEqual(pts[1]);
    expect(seg[2]).toEqual(pts[2]);
  });

  it('wraps past the end of the loop', () => {
    const seg = sliceSegment(square, pts, 350, 450);
    // start@350, vertex@0 (400 wraps), end@450 -> 3 points
    expect(seg).toHaveLength(3);
    expect(seg[1]!.x).toBeCloseTo(pts[0]!.x, 6);
  });

  it('wraps when start is after end', () => {
    const seg = sliceSegment(square, pts, 350, 50);
    expect(seg.length).toBeGreaterThanOrEqual(3);
    expect(seg[seg.length - 1]!.x).toBeCloseTo(pointAtRealMetres(square, pts, 50).x, 6);
  });

  it('a span of a whole loop or more returns the full loop', () => {
    const seg = sliceSegment(square, pts, 0, L + 10);
    expect(seg.length).toBeGreaterThanOrEqual(square.length + 1);
  });
});

describe('the real loop', () => {
  const loop = profile.points;
  const pts = toPoints(loop);
  const fit = fitOutline(pts, { size: 100, pad: 9 });
  const slice = sliceSegment(loop, pts, 15611, 24140).map(fit.map);
  const centroid = {
    x: slice.reduce((a, p) => a + p.x, 0) / slice.length,
    y: slice.reduce((a, p) => a + p.y, 0) / slice.length,
  };

  it('is not mirrored: Winters (the start) plots east of the slice, which sits lower left', () => {
    expect(fit.points[0]!.x).toBeGreaterThan(centroid.x);
    expect(centroid.x).toBeLessThan(50);
    expect(centroid.y).toBeGreaterThan(50);
  });

  it('highlights from the point at 15611 m to the point at 24140 m, in that order', () => {
    const near = (i: number, f: number): { x: number; y: number } =>
      fit.map({
        x: pts[i]!.x + (pts[i + 1]!.x - pts[i]!.x) * f,
        n: pts[i]!.n + (pts[i + 1]!.n - pts[i]!.n) * f,
      });
    const start = near(156, 0.11);
    const end = near(241, 0.4);
    expect(slice[0]!.x).toBeCloseTo(start.x, 1);
    expect(slice[0]!.y).toBeCloseTo(start.y, 1);
    expect(slice[slice.length - 1]!.x).toBeCloseTo(end.x, 1);
    expect(slice[slice.length - 1]!.y).toBeCloseTo(end.y, 1);
  });

  it('maps game distance through the sectors, not linearly', () => {
    const { sectors } = loadSliceTrack().course;
    expect(gameToRealMetres(sectors, 300)).toBe(15933);
    expect(gameToRealMetres(sectors, 1100)).toBe(22531);
    expect(gameToRealMetres(sectors, 2000)).toBe(24140);
  });
});
