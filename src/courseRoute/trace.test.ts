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
  const result = traceRecording(gpx([...lead, ...laps.flat(), point(0, 0)]), { single: true });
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

it('uses a median for five laps, with explicit single-lap overrides', () => {
  const raw = gpx([
    ...Array.from({ length: 5 }, () => rectangle().slice(0, -1)).flat(),
    point(0, 0),
  ]);
  const result = traceRecording(raw);
  expect(result.report).toContain('Method: median of 5 clean laps');
  expect(result.chosenLap).toBeUndefined();
  expect(result.sources).toContain('median of 5 clean laps');
  expect(parseRecording(result.gpx).every((p) => p.ele === 12)).toBe(true);
  expect(traceRecording(raw, { single: true }).report).toContain('Method: single middle lap');
  expect(traceRecording(raw, { lap: 2 }).report).toContain('Chosen lap: 2');
  expect(traceRecording(raw, { lap: 2 }).report).toContain('Method: explicit single lap');
});

it('warns on suspect source heights, preserves them, and documents explicit offsets and names', () => {
  const raw = gpx([point(0, 0, -20), point(20, 0, -10)]);
  const unchanged = traceRecording(raw);
  expect(unchanged.report).toContain('WARNING: Recorded heights below -5 m');
  expect(unchanged.sources).toContain('WARNING: Recorded heights below -5 m');
  expect(parseRouteGpx(unchanged.gpx)[0]!.ele).toBe(-20);
  const adjusted = traceRecording(raw, { heightOffset: 30, name: 'Copper & <Circuit>' });
  expect(parseRecording(adjusted.gpx)[0]!.ele).toBe(10);
  expect(adjusted.sources).toMatch(/^# Copper & <Circuit>/);
  expect(adjusted.gpx).toContain('<desc>Copper &amp; &lt;Circuit&gt;.');
  expect(adjusted.gpx).toContain('Height offset: 30 m');
  expect(adjusted.sources).toContain('Height offset: 30 m');
  expect(adjusted.report).toContain('WARNING: Recorded heights below -5 m');
  for (const heightOffset of [NaN, Infinity, 1e21])
    expect(() => traceRecording(raw, { heightOffset })).toThrow('offset');
});

it('reduces independent scatter over 20 laps and retains square corners within 2 m', () => {
  let seed = 812;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 6;
  const laps = Array.from({ length: 20 }, () => {
    return rectangle()
      .slice(0, -1)
      .map((p) => ({
        ...p,
        lon: p.lon + random() / 111195,
        lat: p.lat + random() / 111195,
        ele: p.ele + random(),
      }));
  });
  const raw = gpx([...laps.flat(), laps[0]![0]!]);
  const result = traceRecording(raw);
  expect(result.laps).toHaveLength(20);
  const points = parseRouteGpx(result.gpx);
  const error = (pts: ReturnType<typeof parseRouteGpx>) => {
    return (
      rectangle().reduce(
        (sum, p) =>
          sum +
          Math.min(
            ...pts.slice(1).map((b, i) => {
              const a = pts[i]!;
              const dx = b.lon - a.lon,
                dy = b.lat - a.lat;
              const t = Math.max(
                0,
                Math.min(
                  1,
                  ((p.lon - a.lon) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy || 1),
                ),
              );
              return haversineM(p, { lon: a.lon + t * dx, lat: a.lat + t * dy });
            }),
          ) **
            2,
        0,
      ) / rectangle().length
    );
  };
  const singles = result.laps.map((_, i) =>
    error(parseRouteGpx(traceRecording(raw, { lap: i + 1 }).gpx)),
  );
  expect(error(points)).toBeLessThan(Math.min(...singles));
  for (const corner of [point(0, 0), point(300, 0), point(300, 200), point(0, 200)])
    expect(Math.min(...points.map((p) => haversineM(p, corner)))).toBeLessThan(2);
});

it('reports missing source heights in median mode and describes offset fallback accurately', () => {
  const raw = gpx([
    ...Array.from({ length: 5 }, () => rectangle().slice(0, -1)).flat(),
    point(0, 0),
  ]).replace(/<ele>.*?<\/ele>/g, '');
  const result = traceRecording(raw, { heightOffset: 8 });
  expect(result.report).toContain('WARNING: No elevations');
  expect(result.sources).toContain('before the height offset');
  expect(parseRecording(result.gpx).every((p) => p.ele === 8)).toBe(true);
  const partial = traceRecording(raw.replace('</trkpt>', '<ele>12</ele></trkpt>'));
  expect(partial.report).toContain('WARNING: Missing elevations');
});

it('excludes laps outside two percent and takes the median height instead of the mean', () => {
  const raw = gpx([
    ...Array.from({ length: 5 }, (_, lap) =>
      rectangle()
        .slice(0, -1)
        .map((p) => ({
          ...p,
          lon: p.lon * (lap === 4 ? 1.1 : 1),
          ele: [10, 20, 30, 100, 500][lap]!,
        })),
    ).flat(),
    point(0, 0, 500),
  ]);
  const result = traceRecording(raw);
  expect(result.laps).toHaveLength(5);
  expect(result.report).toContain('median of 4 clean laps');
  const points = parseRecording(result.gpx);
  expect(points[Math.floor(points.length / 2)]!.ele).toBe(25);
});

it('preserves replacement-pattern characters in the explicit race name', () => {
  const result = traceRecording(gpx(rectangle()), { name: 'Copper $& Circuit' });
  expect(result.gpx).toContain('<desc>Copper $&amp; Circuit.');
});

describe('snapping to the local map and confidence', () => {
  const road = (origin: number) => {
    const c = [
      [0, 0],
      [300, 0],
      [300, 200],
      [0, 200],
    ].map(([x, y]) => point(x! + origin, y! + origin));
    return `<osm version="0.6">${c.map((p, i) => `<node id="${i + 1}" lat="${p.lat}" lon="${p.lon}"/>`).join('')}<way id="9"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="highway" v="residential"/><tag k="name" v="Test Loop"/></way></osm>`;
  };
  const laps = (n: number) =>
    Array.from({ length: n }, (_, lap) =>
      rectangle()
        .slice(0, -1)
        .map((p, i) => ({
          ...p,
          lat: p.lat + Math.sin(i * 7 + lap) / 111195,
          lon: p.lon + Math.cos(i * 3 + lap) / 111195,
        })),
    ).flat();
  it('puts every vertex of a many-lap ride on the mapped road and reports it', () => {
    const result = traceRecording(gpx([...laps(8), point(0, 0)]), { mapXml: road(2) });
    expect(result.snap?.snappedFraction).toBeGreaterThan(0.95);
    expect(result.confidence.level).toBe('high');
    expect(result.report).toContain('Snapped to mapped roads:');
    expect(result.report).toContain('Confidence: high');
    const pts = parseRouteGpx(result.gpx);
    expect(pts[0]).toEqual(pts.at(-1));
    expect(result.lengthM).toBeGreaterThan(990);
    expect(result.lengthM).toBeLessThan(1010);
  });
  it('without a map reports the ride alone and never claims high confidence', () => {
    const result = traceRecording(gpx([...laps(8), point(0, 0)]));
    expect(result.snap).toBeUndefined();
    expect(result.confidence.level).toBe('medium');
    expect(result.report).toContain('Snapped to mapped roads: none (no map supplied)');
  });
  it('a single lap is low confidence', () => {
    expect(traceRecording(gpx(rectangle())).confidence.level).toBe('low');
  });
});
