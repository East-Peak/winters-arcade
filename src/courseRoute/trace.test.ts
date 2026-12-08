import { describe, expect, it } from 'vitest';
import { haversineM, makeRoute } from '../courseSheet/geo';
import { parseRouteGpx, ringFromRoute } from '../courseRing/ringFromRoute';
import { parseRecipe } from './route';
import { parseRecording } from './recording';
import { traceRecording } from './trace';

const point = (x: number, y: number, ele = 12) => ({ lat: y / 111195, lon: x / 111195, ele });
const rectangle = () => {
  const corners = [
    [0, 0],
    [300, 0],
    [300, 200],
    [0, 200],
    [0, 0],
  ];
  return corners
    .slice(0, -1)
    .flatMap(([x, y], i) => {
      const [xx, yy] = corners[i + 1]!;
      const n = Math.hypot(xx! - x!, yy! - y!) / 5;
      return Array.from({ length: n }, (_, j) =>
        point(x! + ((xx! - x!) * j) / n, y! + ((yy! - y!) * j) / n),
      );
    })
    .concat(point(0, 0));
};
const gpx = (points: ReturnType<typeof point>[], tag = 'trkpt') =>
  `<gpx>${tag === 'trkpt' ? '<trk><trkseg>' : '<rte>'}${points.map((p) => `<${tag} lon="${p.lon}" lat="${p.lat}"><ele>${p.ele}</ele></${tag}>`).join('')}${tag === 'trkpt' ? '</trkseg></trk>' : '</rte>'}</gpx>`;

it('finds 12 noisy laps after a lead-in and chooses a representative middle lap', () => {
  const lead = Array.from({ length: 30 }, (_, i) => point(-150 + i * 5, 0));
  const laps = Array.from({ length: 12 }, (_, lap) =>
    rectangle()
      .slice(0, -1)
      .map((p, i) => ({
        ...p,
        lat: p.lat + Math.sin(i * 7 + lap) / 111195,
        lon: p.lon + Math.cos(i * 3 + lap) / 111195,
      })),
  );
  const result = traceRecording(gpx([...lead, ...laps.flat(), point(0, 0)]));
  expect(result.laps).toHaveLength(12);
  expect(result.chosenLap).toBeGreaterThan(1);
  expect(result.chosenLap).toBeLessThan(12);
  for (const lap of result.laps) expect(lap.lengthM).toBeGreaterThan(980);
  expect(result.lengthM).toBeGreaterThan(980);
  expect(result.lengthM).toBeLessThan(1030);
  expect(result.direction).toBe('counter-clockwise');
  expect(traceRecording(gpx([...lead, ...laps.flat(), point(0, 0)]), { lap: 3 }).chosenLap).toBe(3);
});

it('keeps a single loop, closes its seam, preserves corners within two meters and uses heights', () => {
  const result = traceRecording(gpx(rectangle()));
  expect(result.laps).toHaveLength(1);
  expect(result.shape).toBe('loop');
  const pts = parseRouteGpx(result.gpx);
  expect(pts[0]).toEqual(pts.at(-1));
  for (const corner of [point(0, 0), point(300, 0), point(300, 200), point(0, 200)])
    expect(Math.min(...pts.map((p) => haversineM(p, corner)))).toBeLessThan(2);
  for (let i = 1; i < pts.length; i++) expect(haversineM(pts[i - 1]!, pts[i]!)).toBeLessThan(10.2);
  expect(result.gpx).toContain('creator="course-trace"');
  expect(result.gpx).toContain('Heights from the supplied file');
  expect(result.sources).toContain('must not be re-run through `course:route`');
  expect(parseRecipe(JSON.parse(result.recipe)).waypoints.length).toBeLessThanOrEqual(100);
  expect(result.lengthM).toBeCloseTo(makeRoute(pts).length, 5);
  expect(traceRecording(gpx(rectangle().reverse())).direction).toBe('clockwise');
});

it('supports routepoints, missing heights, point-to-point and exact out-and-back output', () => {
  const line = Array.from({ length: 101 }, (_, i) => point(i * 5, 0));
  const raw = gpx([...line, ...line.slice(0, -1).reverse()], 'rtept').replace(
    /<ele>.*?<\/ele>/g,
    '',
  );
  const result = traceRecording(raw, {
    shape: 'out-and-back',
    name: 'Copper Circuit',
    note: 'Supplied test route',
  });
  expect(result.laps).toHaveLength(1);
  expect(result.lengthM).toBeCloseTo(1000, 0);
  expect(() => ringFromRoute(result.gpx, 'out-and-back')).not.toThrow();
  expect(result.direction).toBe('not applicable');
  expect(result.sources).toContain('Supplied test route');
  expect(result.report).toContain('WARNING: No elevations');
  expect(parseRouteGpx(result.gpx).every((p) => p.ele === 0)).toBe(true);
  expect(traceRecording(gpx(line)).shape).toBe('point-to-point');
});

it('discards huge metadata, extensions and point lookalikes without leaking them', () => {
  const secret = 'PRIVATE_MARKER';
  const junk = `<metadata><name>${secret.repeat(100000)}</name><author>Invented Rider</author><link href="https://invalid.example"/></metadata><extensions><trkpt lat="89" lon="89"/></extensions>`;
  const raw = gpx(rectangle())
    .replace('<gpx>', `<gpx>${junk}`)
    .replace(
      '<ele>12</ele>',
      `<ele>12</ele><extensions><ele>999</ele><name>${secret}</name></extensions><time>2020-01-01</time>`,
    );
  const result = traceRecording(raw);
  for (const output of [result.gpx, result.recipe, result.sources, result.report]) {
    expect(output).not.toContain(secret);
    expect(output).not.toContain('Invented Rider');
    expect(output).not.toContain('invalid.example');
    expect(output).not.toContain('2020-01-01');
  }
  expect(parseRecording(raw)).toHaveLength(rectangle().length);
});

describe('strict untrusted input', () => {
  it.each([
    '',
    '<gpx><trk></gpx>',
    '<gpx/><gpx/>',
    '<!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///secret">]><gpx/>',
    '<gpx><rte><rtept lat="&x;" lon="0"/></rte></gpx>',
    gpx([point(0, 0), point(1, 1)]).replace('lon="0"', 'lon="0" lon="1"'),
    gpx([point(0, 0), point(1, 1)]).replace('lat="0"', 'lat="91"'),
    gpx([point(0, 0), point(1, 1)]).replace('<ele>12</ele>', '<ele>NaN</ele>'),
    gpx([point(0, 0), point(1, 1)]).replace(
      '</trkseg>',
      '</trkseg><trkseg><trkpt lat="1" lon="1"/></trkseg>',
    ),
  ])('rejects malformed or ambiguous input', (raw) => expect(() => parseRecording(raw)).toThrow());
  it('caps input at 20 MB and rejects stationary routes and invalid lap overrides', () => {
    expect(() => parseRecording(' '.repeat(20_000_001))).toThrow('20 MB');
    expect(() => traceRecording(gpx([point(0, 0), point(0, 0)]))).toThrow();
    for (const lap of [0, 2, 1.2, NaN])
      expect(() => traceRecording(gpx(rectangle()), { lap })).toThrow('lap');
    expect(() => traceRecording(gpx([point(0, 0), point(500, 0)]), { shape: 'loop' })).toThrow(
      '30 m',
    );
  });
});

it('thins dense samples toward 10 m spacing while reducing jitter', () => {
  const dense = Array.from({ length: 1001 }, (_, i) => point(i, Math.sin(i * 2) * 0.6));
  const result = traceRecording(gpx(dense));
  const pts = parseRouteGpx(result.gpx);
  expect(pts.length).toBeLessThan(140);
  expect(pts.length).toBeGreaterThanOrEqual(100);
  expect(Math.max(...pts.slice(1, -1).map((p) => Math.abs(p.lat * 111195)))).toBeLessThan(0.6);
});

it('refuses a loop mislabeled as out-and-back instead of replacing half its geometry', () => {
  expect(() => traceRecording(gpx(rectangle()), { shape: 'out-and-back' })).toThrow('retrace');
});

it.each([2, 3, 12])('counts %i complete repeated laps with no lead-in', (count) => {
  const raw = gpx([
    ...Array.from({ length: count }, () => rectangle().slice(0, -1)).flat(),
    point(0, 0),
  ]);
  expect(traceRecording(raw).laps).toHaveLength(count);
});

it('keeps partial elevations and warns clearly', () => {
  const raw = gpx([point(0, 0, 10), point(20, 0, 20), point(40, 0, 30)]).replace(
    '<ele>20</ele>',
    '',
  );
  const result = traceRecording(raw);
  expect(result.report).toContain('WARNING: Missing elevations');
  const pts = parseRouteGpx(result.gpx);
  expect(pts[0]!.ele).toBe(10);
  expect(pts.at(-1)!.ele).toBe(30);
  expect(pts.some((p) => p.ele === 0)).toBe(true);
});

it('detects laps when sparse samples fall at different positions on each lap', () => {
  const circuit = rectangle();
  const laps = Array.from({ length: 6 }, (_, lap) =>
    circuit.slice(lap % 2 ? 2 : 0, -1).filter((_, i) => i % 4 === 0),
  );
  const result = traceRecording(gpx([...laps.flat(), point(0, 0)]));
  expect(result.laps).toHaveLength(6);
  expect(result.lengthM).toBeGreaterThan(970);
  expect(result.lengthM).toBeLessThan(1020);
});

it('rejects geometry that would exceed the output sampling budget and unrepresentable heights', () => {
  expect(() =>
    traceRecording('<gpx><rte><rtept lat="0" lon="0"/><rtept lat="0" lon="12"/></rte></gpx>'),
  ).toThrow('limit');
  expect(() => traceRecording(gpx([point(0, 0, 1e21), point(20, 0)]))).toThrow('elevation');
});

it('accepts a dense 120 km recording below the byte cap when its output fits', () => {
  const raw =
    '<gpx><rte>' +
    Array.from(
      { length: 200001 },
      (_, i) => `<rtept lat="0" lon="${((i * 0.6) / 111195).toFixed(6)}"/>`,
    ).join('') +
    '</rte></gpx>';
  expect(new TextEncoder().encode(raw).length).toBeLessThan(20_000_000);
  const result = traceRecording(raw);
  expect(result.lengthM).toBeGreaterThan(119900);
  expect(result.lengthM).toBeLessThan(120100);
  expect(() => parseRouteGpx(result.gpx)).not.toThrow();
}, 20000);
