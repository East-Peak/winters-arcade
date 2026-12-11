import { describe, expect, it } from 'vitest';
import { smoothElevation, lintGeometry } from './quality';
const samples = () =>
  Array.from({ length: 9 }, (_, i) => ({ s: i * 25, ele: i === 4 ? 11.3 : 10 }));
const grade = {
  source: { url: 'https://example.org/survey', date: '2026-12-10' },
  maxAbsGrade: 0.005,
};
it('repairs an isolated 1.3 m spike and reports before/after without mutating samples', () => {
  const s = samples(),
    r = smoothElevation(s, grade);
  expect(r.samples[4]!.ele).toBe(10);
  expect(s[4]!.ele).toBe(11.3);
  expect(r.changes).toHaveLength(1);
  expect(r.before.ascentM).toBeCloseTo(1.3);
  expect(r.after.ascentM).toBe(0);
});
it('repairs a dip but preserves sustained real climbs, long laps, and uncited grade', () => {
  const dip = samples();
  dip[4]!.ele = 8.7;
  expect(smoothElevation(dip, grade).changes).toHaveLength(1);
  for (const [s, g] of [
    [samples().map((p, i) => ({ ...p, ele: 10 + i })), grade],
    [samples().map((p) => ({ ...p, s: p.s * 50 })), grade],
    [samples(), { ...grade, maxAbsGrade: 0.06 }],
    [samples(), undefined],
  ] as const)
    expect(smoothElevation(s, g).changes).toHaveLength(0);
});
it('rejects malformed elevation distances and never smooths consecutive noisy samples', () => {
  expect(() =>
    smoothElevation(
      [
        { s: 0, ele: 1 },
        { s: 0, ele: 2 },
      ],
      grade,
    ),
  ).toThrow();
  const s = samples();
  s[3]!.ele = 11.3;
  expect(smoothElevation(s, grade).changes).toHaveLength(0);
});
const pieces = [
  { length: 10, curvature: (66 * Math.PI) / 180 / 10 },
  { length: 20, curvature: 0 },
  { length: 10, curvature: (-66 * Math.PI) / 180 / 10 },
  { length: 200, curvature: 0 },
];
it('blocks opposing 66-degree turns 20 m apart, including across the loop seam', () => {
  expect(
    lintGeometry({ pieces, closed: true, points: [] }).findings.some(
      (f) => f.kind === 'opposing-turns',
    ),
  ).toBe(true);
  expect(
    lintGeometry({
      pieces: [pieces[2]!, pieces[3]!, pieces[0]!, pieces[1]!],
      closed: true,
      points: [],
    }).findings.some((f) => f.kind === 'opposing-turns'),
  ).toBe(true);
  expect(
    lintGeometry({
      pieces: pieces.map((p) => ({ ...p, curvature: Math.abs(p.curvature) })),
      closed: true,
      points: [],
    }).findings.some((f) => f.kind === 'opposing-turns'),
  ).toBe(false);
});
it('blocks historical misalignment holds, never treats missing evidence as clear', () => {
  const r = lintGeometry({
    pieces: [],
    closed: true,
    points: [],
    alignmentFindings: [{ startM: 20, endM: 40, notes: 'held to 7 m for misalignment' }],
  });
  expect(r.findings.some((f) => f.kind === 'alignment-hold')).toBe(true);
  expect(r.promotable).toBe(false);
  expect(r.missing).toContain('local land-use extract');
});
it('detects a corridor crossing a polygon even when neither endpoint is inside', () => {
  const xml =
    '<osm><node id="1" lat="-0.0001" lon="-0.0001"/><node id="2" lat="0.0001" lon="-0.0001"/><node id="3" lat="0.0001" lon="0.0001"/><node id="4" lat="-0.0001" lon="0.0001"/><way id="5"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="landuse" v="grass"/></way></osm>';
  const r = lintGeometry({
    pieces: [],
    closed: false,
    points: [
      { lat: 0, lon: -0.001 },
      { lat: 0, lon: 0.001 },
    ],
    landXml: xml,
    alignmentFindings: [],
  });
  expect(r.findings.some((f) => f.kind === 'non-road-corridor')).toBe(true);
  expect(r.promotable).toBe(false);
});
import { piecesFromLine } from './quality';
const m = (x: number, y: number) => ({ lat: y / 111195, lon: x / 111195 });
it('derives turn pieces from a polyline for courses without compiled pieces', () => {
  // east 100 m, a sharp left (north) 20 m, a sharp right (east) 100 m: opposing 90 degree turns 20 m apart.
  const line = [m(0, 0), m(100, 0), m(100, 20), m(200, 20)];
  const pieces = piecesFromLine(line);
  const lint = lintGeometry({
    pieces,
    closed: false,
    points: [],
    alignmentFindings: [],
    landXml: '<osm/>',
  });
  expect(lint.findings.some((f) => f.kind === 'opposing-turns')).toBe(true);
  const gentle = piecesFromLine([m(0, 0), m(100, 0), m(100, 200), m(200, 200)]);
  expect(
    lintGeometry({
      pieces: gentle,
      closed: false,
      points: [],
      alignmentFindings: [],
    }).findings.filter((f) => f.kind === 'opposing-turns'),
  ).toHaveLength(0);
  expect(pieces.reduce((n, p) => n + p.length, 0)).toBeCloseTo(220, 0);
});

describe('start line offset from route seam', () => {
  const sectors = [{ realStartM: 0, realEndM: 1000, gameStart: 0, gameEnd: 990 }];
  const lint = (gameM: number) =>
    lintGeometry({
      pieces,
      closed: true,
      points: [],
      seam: { sectors, corners: [{ realM: 400, gameM }] },
    }).findings.filter((f) => f.kind === 'seam-offset');
  it('blocks a corner whose game meter is far from the sector mapping of its real meter', () => {
    const [finding] = lint(396 + 110);
    expect(finding?.detail).toMatch(/start line offset from route seam/);
    expect(finding?.detail).toMatch(/110\.0 m/);
  });
  it('accepts corners within a few meters of the mapping, and courses with no corner table', () => {
    expect(lint(396 + 3)).toEqual([]);
    expect(
      lintGeometry({ pieces, closed: true, points: [] }).findings.filter(
        (f) => f.kind === 'seam-offset',
      ),
    ).toEqual([]);
  });
});

it('keeps all findings when a turn is split into fragments below the angular threshold', () => {
  const arc = { length: 20, curvature: (-94.3 * Math.PI) / 180 / 20 };
  const input = {
    closed: true,
    points: [
      { lat: 0, lon: -0.001 },
      { lat: 0, lon: 0.001 },
    ],
    landXml:
      '<osm><node id="1" lat="-0.0001" lon="-0.0001"/><node id="2" lat="0.0001" lon="-0.0001"/><node id="3" lat="0.0001" lon="0.0001"/><node id="4" lat="-0.0001" lon="0.0001"/><way id="5"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="landuse" v="grass"/></way></osm>',
    alignmentFindings: [{ startM: 20, endM: 40, notes: 'alignment hold' }],
  };
  const before = [{ length: 20, curvature: (89.9 * Math.PI) / 180 / 20 }];
  const after = [{ length: 200, curvature: 0 }];
  const expected = lintGeometry({ ...input, pieces: [...before, arc, ...after] });
  expect(expected.findings.map((f) => f.kind)).toEqual([
    'opposing-turns',
    'alignment-hold',
    'non-road-corridor',
  ]);
  expect(
    lintGeometry({
      ...input,
      pieces: [...before, { ...arc, length: 10 }, { ...arc, length: 10 }, ...after],
    }),
  ).toEqual(expected);
});

it('reassembles a turn crossing the lap seam before applying angular thresholds', () => {
  const arc = { length: 10, curvature: (-94.3 * Math.PI) / 180 / 20 };
  const rest = [
    { length: 200, curvature: 0 },
    { length: 20, curvature: (89.9 * Math.PI) / 180 / 20 },
  ];
  const pieces = [arc, ...rest, arc];
  const result = lintGeometry({ pieces, closed: true, points: [] });
  expect(result.findings).toEqual([
    {
      kind: 'opposing-turns',
      startM: 210,
      endM: 10,
      detail: '89.9 / -94.3 degrees, 0.0 m between turns',
    },
  ]);
  expect(lintGeometry({ pieces, closed: false, points: [] }).findings).toEqual([]);
  expect(lintGeometry({ pieces: [arc, arc], closed: true, points: [] }).findings).toEqual([]);
});
