import { describe, expect, it } from 'vitest';
import { assemble, batches, parseRecipe, resample, routerWaypoints, toGpx, totals } from './route';
import { haversineM } from '../courseSheet/geo';
import { lapTrack, parseGpx } from '../courseDraft/gpx';

const a = { lat: 37, lon: -122 };
const b = { lat: 37.001, lon: -122 };
const c = { lat: 37.002, lon: -122 };
const recipe = {
  name: 'Coastal lap',
  shape: 'loop',
  waypoints: [
    [37, -122],
    [37.001, -122],
  ],
};

describe('recipe', () => {
  it('accepts all shapes and closes loops exactly once', () => {
    expect(routerWaypoints(parseRecipe(recipe))).toEqual([a, b, a]);
    expect(
      routerWaypoints(parseRecipe({ ...recipe, waypoints: [...recipe.waypoints, [37, -122]] })),
    ).toEqual([a, b, a]);
    for (const shape of ['out-and-back', 'point-to-point'])
      expect(routerWaypoints(parseRecipe({ ...recipe, shape }))).toEqual([a, b]);
  });
  it.each([
    null,
    {},
    { ...recipe, name: '' },
    { ...recipe, shape: 'circle' },
    { ...recipe, shape: ['loop'] },
    { ...recipe, extra: true },
    { ...recipe, waypoints: [[37, -122]] },
    {
      ...recipe,
      waypoints: [
        [37, -122],
        [37, -122],
      ],
    },
    ...[
      [91, 0],
      [0, 181],
      [NaN, 0],
      ['37', 0],
      [0, 0, 0],
    ].map((p) => ({ ...recipe, waypoints: [[37, -122], p] })),
  ])('rejects invalid recipe %j', (value) => expect(() => parseRecipe(value)).toThrow());
});

it('reverses the exact outbound line without repeating the turnaround', () => {
  const line = [a, b, c];
  expect(assemble(line, 'out-and-back')).toEqual([a, b, c, b, a]);
  expect(assemble(line, 'point-to-point')).toEqual(line);
  expect(line).toEqual([a, b, c]);
});

it('resamples across short and duplicate segments and keeps both endpoints', () => {
  const line = resample([a, a, b, c]);
  expect(line[0]).toEqual(a);
  expect(line.at(-1)).toEqual(c);
  for (let i = 1; i < line.length - 1; i++)
    expect(haversineM(line[i - 1]!, line[i]!)).toBeCloseTo(25, 3);
  expect(resample([a, { lat: 37.00001, lon: -122 }])).toHaveLength(2);
  expect(() => resample([a, a])).toThrow();
  expect(() => resample([a, b], 0)).toThrow();
  const closed = resample([a, b, a]);
  expect(closed[0]).toEqual(closed.at(-1));
});

it('batches at 60 without losing order or creating empty requests', () => {
  expect(batches([])).toEqual([]);
  const input = Array.from({ length: 121 }, (_, i) => i);
  expect(batches(input).map((p) => p.length)).toEqual([60, 60, 1]);
  expect(batches(input).flat()).toEqual(input);
});

it('writes deterministic compiler-compatible GPX and measures positive climb', () => {
  const pts = [
    { ...a, ele: 10 },
    { ...b, ele: 12.34 },
    { ...c, ele: 11 },
  ];
  const gpx = toGpx(pts);
  expect(gpx).toContain('<trk><name>lap</name><trkseg>');
  expect(gpx).toContain('<trkpt lat="37.001000" lon="-122.000000"><ele>12.3</ele></trkpt>');
  expect(gpx).toBe(toGpx(pts));
  expect(lapTrack(parseGpx(gpx), 'lap').points).toEqual(
    pts.map((p) => ({ ...p, ele: Number(p.ele.toFixed(1)) })),
  );
  expect(totals(pts).climbFt).toBeCloseTo(2.34 / 0.3048);
  expect(totals(pts).miles).toBeCloseTo(haversineM(a, c) / 1609.344);
  expect(() => toGpx([{ ...a, ele: NaN }])).toThrow();
});
