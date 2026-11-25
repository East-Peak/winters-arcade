import { describe, expect, it } from 'vitest';
import type { GradeBand, RoadAhead } from '../../game/situation';
import {
  BAND_COLOURS,
  markX,
  progressFraction,
  REDRAW_M,
  ridgePoints,
  roadYs,
  scaleRoad,
  shouldRedraw,
  sliceBand,
  sliceLive,
  sliceRect,
  yAtAhead,
} from './terrain';

const BANDS: GradeBand[] = ['down', 'flat', 'rolling', 'climb', 'steep'];
const frame = { top: 20, bottom: 90 };

describe('BAND_COLOURS', () => {
  it('has a distinct colour for every band', () => {
    expect(Object.keys(BAND_COLOURS).sort()).toEqual([...BANDS].sort());
    expect(new Set(Object.values(BAND_COLOURS)).size).toBe(BANDS.length);
  });
});

describe('scaleRoad', () => {
  it('keeps the real range when it is wide enough', () => {
    expect(scaleRoad(-5, 20)).toEqual({ lo: -5, hi: 20 });
  });
  it('widens a flat road to 6 m around its middle, so it looks flat', () => {
    expect(scaleRoad(0, 0)).toEqual({ lo: -3, hi: 3 });
    expect(scaleRoad(1, 2)).toEqual({ lo: -1.5, hi: 4.5 });
  });
});

const road = (rises: number[], bands: GradeBand[] = []): RoadAhead => ({
  points: rises.map((rise, i) => ({
    ahead: (i * 400) / (rises.length - 1),
    rise,
    band: bands[i] ?? 'flat',
  })),
  min: Math.min(0, ...rises),
  max: Math.max(0, ...rises),
  marks: [],
});

describe('roadYs', () => {
  it('maps the lowest rise to the bottom and the highest to the top', () => {
    const r = road([0, 10, 20]);
    const ys = roadYs(r, frame);
    expect(ys[0]).toBe(90);
    expect(ys[2]).toBe(20);
    expect(ys[1]).toBe(55);
  });
  it('draws a flat road mid-frame, not as noise', () => {
    const ys = roadYs(road([0, 0.5, -0.5, 0]), frame);
    for (const y of ys) expect(y).toBeGreaterThan(55 - 10);
    for (const y of ys) expect(y).toBeLessThan(55 + 10);
  });
});

describe('ridgePoints and slices', () => {
  it('spreads x from 0 to 100 across the window', () => {
    expect(ridgePoints(road([0, 10, 20]), [90, 55, 20])).toBe('0,90 50,55 100,20');
  });
  it('a slice runs from its average height down to the floor', () => {
    expect(sliceRect([90, 50, 20], 0)).toEqual({ y: 70, height: 30 });
    expect(sliceRect([90, 50, 20], 1)).toEqual({ y: 35, height: 65 });
  });
});

describe('marks', () => {
  it('places a mark across the window, clamped', () => {
    expect(markX(0)).toBe(0);
    expect(markX(100)).toBe(25);
    expect(markX(400)).toBe(100);
    expect(markX(900)).toBe(100);
  });
  it('finds the line height under a mark by interpolating', () => {
    const ys = [90, 50, 20]; // points at 0, 200, 400 m
    expect(yAtAhead(ys, 0, 400)).toBe(90);
    expect(yAtAhead(ys, 100, 400)).toBe(70);
    expect(yAtAhead(ys, 400, 400)).toBe(20);
    expect(yAtAhead(ys, 999, 400)).toBe(20);
    expect(yAtAhead([], 10, 400)).toBe(55);
  });
});

describe('shouldRedraw', () => {
  it('redraws first, then only after the rider has moved 5 m either way', () => {
    expect(REDRAW_M).toBe(5);
    expect(shouldRedraw(null, 100)).toBe(true);
    expect(shouldRedraw(100, 104.9)).toBe(false);
    expect(shouldRedraw(100, 105)).toBe(true);
    expect(shouldRedraw(100, 40)).toBe(true);
  });
  it('redraws on junk input rather than freezing', () => {
    expect(shouldRedraw(100, NaN)).toBe(false);
  });
});

describe('progressFraction', () => {
  it('is distance over the slice, clamped to 0..1', () => {
    expect(progressFraction(0, 2000)).toBe(0);
    expect(progressFraction(500, 2000)).toBe(0.25);
    expect(progressFraction(2500, 2000)).toBe(1);
    expect(progressFraction(-5, 2000)).toBe(0);
    expect(progressFraction(NaN, 2000)).toBe(0);
    expect(progressFraction(5, 0)).toBe(0);
  });
});

describe('sliceLive', () => {
  it('is false for a slice that starts at or past the end of the course', () => {
    expect(sliceLive(0, 0, 2000)).toBe(true);
    expect(sliceLive(1900, 9, 2000)).toBe(true); // starts at 1990 m
    expect(sliceLive(1900, 10, 2000)).toBe(false); // starts at exactly 2000 m
    expect(sliceLive(1990, 5, 2000)).toBe(false);
    expect(sliceLive(1999, 0, 2000)).toBe(true);
  });
});

describe('sliceBand', () => {
  const pts = (rises: number[]): RoadAhead['points'] =>
    rises.map((rise, i) => ({ ahead: i * 10, rise, band: 'flat' as const }));
  it('bands a slice by the gradient across it, not the gradient at its start', () => {
    // flat at the start of the slice, then a 9% ramp: the point band says flat, the slice is steep
    const points: RoadAhead['points'] = [
      { ahead: 0, rise: 0, band: 'flat' },
      { ahead: 10, rise: 0.9, band: 'steep' },
    ];
    expect(sliceBand(points, 0)).toBe('steep');
    expect(sliceBand(pts([0, -0.5]), 0)).toBe('down');
    expect(sliceBand(pts([0, 0.05]), 0)).toBe('flat');
    expect(sliceBand(pts([0, 0.3]), 0)).toBe('rolling');
    expect(sliceBand(pts([0, 0.6]), 0)).toBe('climb');
  });
  it('falls back to the point band for a degenerate slice', () => {
    expect(
      sliceBand(
        [
          { ahead: 5, rise: 1, band: 'climb' },
          { ahead: 5, rise: 2, band: 'steep' },
        ],
        0,
      ),
    ).toBe('climb');
    expect(sliceBand([{ ahead: 0, rise: 0, band: 'down' }], 0)).toBe('down');
  });
});
