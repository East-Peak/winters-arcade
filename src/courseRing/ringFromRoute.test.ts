import { expect, it } from 'vitest';
import { assemble, toGpx, totals } from '../courseRoute/route';
import { parseRouteGpx, ringFromRoute } from './ringFromRoute';
import { courseRing } from './courseRing';
import { makeRoute } from '../courseSheet/geo';

const line = [
  { lat: 38, lon: -122, ele: 10 },
  { lat: 38, lon: -121.99, ele: 30 },
  { lat: 37.99, lon: -121.99, ele: 20 },
];
it('uses route totals and the compiled smoothing and scale for loops', () => {
  const pts = [...line, line[0]!];
  const ring = ringFromRoute(toGpx(pts));
  const distance = makeRoute(pts);
  const compiled = courseRing(pts.map((p, i) => ({ ...p, m: distance.cum[i]! })));
  expect(ring.points).toEqual(compiled.points);
  expect(ring.points).toHaveLength(240);
  expect(ring.lapM).toBeCloseTo(totals(pts).miles * 1609.344);
  expect(ring.climbM).toBeCloseTo(20);
  expect(ring.source).toBe('route');
  expect(ring.shape).toBe('loop');
});
it('keeps open endpoints apart and draws only the outbound leg', () => {
  const open = ringFromRoute(toGpx(line), 'point-to-point');
  const back = ringFromRoute(toGpx(assemble(line, 'out-and-back')), 'out-and-back');
  expect(back.points).toEqual(open.points);
  expect(open.points).toHaveLength(240);
  expect(Math.max(...open.points.map((p) => Math.hypot(p[0], p[1])))).toBeCloseTo(100, 0);
  expect(back.lapM).toBeCloseTo(open.lapM * 2);
  expect(back.climbM).toBeCloseTo(30);
  expect(open.points[0]).not.toEqual(open.points.at(-1));
  expect(open.points.at(-1)![1]).toBeGreaterThan(open.points[0]![1]);
});
it('rejects unsupported, malformed, missing, nonfinite, oversized, and stationary input', () => {
  const valid = toGpx(line);
  for (const bad of [
    '',
    valid.replace('<ele>10.0</ele>', ''),
    valid.replace('38.000000', 'NaN'),
    valid.replace('38.000000', '91'),
    valid.replace('</trkpt>', '</wrong>'),
    valid.replace('<trkseg>', '<trkseg><extensions/>'),
    valid.replace('</gpx>', '</gpx>junk'),
    '<!DOCTYPE gpx>' + valid,
    toGpx([line[0]!, line[0]!]),
    ' '.repeat(8_000_001),
  ])
    expect(() => ringFromRoute(bad)).toThrow(/route|GPX|8 MB/);
  expect(() => ringFromRoute(valid, 'bad' as 'loop')).toThrow(/shape/);
  expect(() => ringFromRoute(valid, 'out-and-back')).toThrow(/out-and-back/);
});

it('handles dense tracks below the byte cap without argument-count overflow', () => {
  const points = Array.from(
    { length: 130_000 },
    (_, i) => `<trkpt lat="0" lon="${i % 2}"><ele>0</ele></trkpt>`,
  ).join('');
  const text = toGpx([]).replace('<trkseg>\n', `<trkseg>\n${points}`);
  expect(new TextEncoder().encode(text).byteLength).toBeLessThan(8_000_000);
  expect(ringFromRoute(text).points).toHaveLength(240);
});

// A loop's visual seam must not invent distance absent from the recorded route.
it('reports recorded distance even when loop endpoints have a gap', () => {
  const ring = ringFromRoute(toGpx(line), 'loop');
  expect(ring.lapM).toBeCloseTo(totals(line).miles * 1609.344);
});

it('accepts a traced lap whose creator and description differ from the router output', () => {
  const routed = toGpx([
    { lat: 38.27, lon: -122.27, ele: 7 },
    { lat: 38.271, lon: -122.27, ele: 8 },
    { lat: 38.271, lon: -122.271, ele: 9 },
  ]);
  const traced = routed
    .replace(/creator="[^"]*"/, 'creator="course-route-script"')
    .replace(/<desc>[^<]*<\/desc>/, '<desc>Traced lap, one of several. Heights as given.</desc>');
  expect(traced).not.toBe(routed);
  expect(parseRouteGpx(traced)).toEqual(parseRouteGpx(routed));
  expect(() => parseRouteGpx(traced.replace('<desc>', '<desc><script>'))).toThrow(
    'expected course:route GPX',
  );
});
