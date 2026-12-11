import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { aerialWidthSource } from './aerialWidthProfile';
import { withRoadWidth, type WidthRoute } from './roadWidth';
import type { AerialWidthEvidence } from './aerialWidthEvidence';
import { loadWidthTrack } from './widthFiles';
import { roadWidthAt, requestedRoadWidthAt } from '../track/roadWidth';
import { compiledRegistry } from '../track/courses/catalog';

const dir = new URL('../../courses-src/cats-hill-classic/', import.meta.url);
const base = loadWidthTrack(dir);
const route: WidthRoute = {
  ...JSON.parse(readFileSync(new URL('width.json', dir), 'utf8')).route,
  lengthM: 300,
};
const track = {
  ...base,
  length: 300,
  course: {
    ...base.course,
    sectors: [
      { ...base.course.sectors[0]!, realStartM: 0, realEndM: 300, gameStart: 0, gameEnd: 300 },
    ],
  },
};
const row = (startM: number, endM: number, widthM: number | null) => ({
  startM,
  endM,
  widthM,
  offsetM: null,
  confidence: 0.7,
  source: 'aerial-read' as const,
  method: widthM === null ? ('unknown' as const) : ('measured' as const),
});
const evidence = (): AerialWidthEvidence => ({
  schema: 1,
  route,
  status: 'review-required',
  resolved: [
    row(0, 100, 10),
    row(100, 110, 6),
    row(110, 150, 10),
    row(150, 175, null),
    row(175, 300, 12),
  ],
  alignmentFindings: [],
});
it('preserves a ten-meter-long pinch, local flares, bridges unknowns, and closes the seam', () => {
  const source = aerialWidthSource(track, evidence(), route);
  const t = withRoadWidth(track, source, route);
  for (const s of [100, 105, 110]) expect(requestedRoadWidthAt(t, s).width).toBe(6);
  expect(requestedRoadWidthAt(t, 240).width).toBeCloseTo(12, 10);
  expect(requestedRoadWidthAt(t, 162).width).toBeGreaterThan(10);
  expect(requestedRoadWidthAt(t, 162).width).toBeLessThan(12);
  expect(requestedRoadWidthAt(t, 0)).toEqual(requestedRoadWidthAt(t, 300));
  expect(source.knots.some((k) => k.source.includes('bridge'))).toBe(true);
  for (const k of source.knots.filter((k) => k.source.includes('bridge'))) {
    expect(k.basis).toBe('estimate');
    expect(k.confidence).toBe('low');
  }
});
it('honors resolved owner corrections and holds alignment findings at seven without moving the route', () => {
  const data = evidence();
  data.resolved[1] = { ...row(100, 110, 8), source: 'owner' };
  data.alignmentFindings = [{ startM: 200, endM: 220, notes: 'Parking island' }];
  const t = withRoadWidth(track, aerialWidthSource(track, data, route), route);
  expect(requestedRoadWidthAt(t, 105).width).toBeCloseTo(8, 10);
  for (const s of [200, 210, 220]) expect(requestedRoadWidthAt(t, s).width).toBe(7);
  expect(t.samples).toBe(track.samples);
  expect(() => aerialWidthSource(track, data, { ...route, sha256: 'f'.repeat(64) })).toThrow(
    /route/,
  );
});
it('adopts all22 aerial layers identically in browser and study, retaining Cats upper street', async () => {
  let count = 0;
  for (const id of compiledRegistry.ids) {
    const course = (await compiledRegistry.load(id))!;
    if (course.course.kind !== 'criterium') continue;
    count++;
    const t = course.build(1),
      node = loadWidthTrack(new URL(`../../courses-src/${id}/`, import.meta.url));
    expect(t.widthProfile).toEqual(node.widthProfile);
    const data = JSON.parse(
      readFileSync(
        new URL(`../../courses-src/${id}/out/aerial-read-width.json`, import.meta.url),
        'utf8',
      ),
    ) as AerialWidthEvidence;
    for (const h of data.alignmentFindings ?? [])
      for (let real = h.startM; real <= Math.min(h.endM, t.widthProfile!.lengthM); real += 1) {
        const m = t.widthProfile!.mapping.find((m) => real <= m.realEndM)!;
        const game =
          m.gameStart +
          ((real - m.realStartM) * (m.gameEnd - m.gameStart)) / (m.realEndM - m.realStartM);
        expect(roadWidthAt(t, game).width, `${id} held at ${real}`).toBeCloseTo(7, 8);
      }
    expect(
      t.widthProfile!.knots.some((k) => (k as { source?: string }).source?.includes('aerial')),
    ).toBe(true);
  }
  expect(count).toBe(22);
  const cats = loadWidthTrack(dir);
  const toGame = (real: number) => {
    const m = cats.widthProfile!.mapping.find((m) => real <= m.realEndM)!;
    return (
      m.gameStart +
      ((real - m.realStartM) * (m.gameEnd - m.gameStart)) / (m.realEndM - m.realStartM)
    );
  };
  // Local compression reserves more room for the bounded taper into the next pinch.
  const flare = requestedRoadWidthAt(cats, toGame(210)).width;
  expect(flare).toBeGreaterThan(11);
  expect(flare).toBeLessThanOrEqual(12);
  for (const real of [550, 600, 700, 775]) expect(roadWidthAt(cats, toGame(real)).width).toBe(6.5);
});

it('bridges visually unknown reference-only cells without manufacturing a fallback flare', () => {
  const data = evidence();
  data.resolved[3] = { ...row(150, 175, 18), source: 'reference-lap' };
  const t = withRoadWidth(track, aerialWidthSource(track, data, route), route);
  const bridged = withRoadWidth(track, aerialWidthSource(track, evidence(), route), route);
  expect(requestedRoadWidthAt(t, 162)).toEqual(requestedRoadWidthAt(bridged, 162));
});

it('lets an owner correction supersede an alignment hold, including its shoulders', () => {
  const data = evidence();
  data.resolved = [row(0, 100, 10), { ...row(100, 160, 8), source: 'owner' }, row(160, 300, 10)];
  data.alignmentFindings = [{ startM: 80, endM: 180, notes: 'Old alignment concern' }];
  const t = withRoadWidth(track, aerialWidthSource(track, data, route), route);
  expect(requestedRoadWidthAt(t, 130).width).toBeCloseTo(8, 10);
  expect(requestedRoadWidthAt(t, 90).width).toBe(7);
});

it('holds the additional curb-bias stretches named in the written aerial report', async () => {
  for (const [id, intervals] of [
    [
      'golden-state-circuit-race',
      [
        [1875, 2375],
        [2625, 2825],
      ],
    ],
    ['golden-state-criterium', [[1175, 1325]]],
  ] as const) {
    const t = (await compiledRegistry.load(id))!.build(1);
    for (const [from, to] of intervals)
      for (let real = from; real <= to; real++) {
        const m = t.widthProfile!.mapping.find((m) => real <= m.realEndM)!;
        const s =
          m.gameStart +
          ((real - m.realStartM) * (m.gameEnd - m.gameStart)) / (m.realEndM - m.realStartM);
        expect(roadWidthAt(t, s).width, `${id} ${real}`).toBeCloseTo(7, 8);
      }
  }
});

it('bridges unknown lap-end pavement without spreading a hold across the opening straight', () => {
  const data = evidence();
  data.resolved = [row(0, 200, 12), row(200, 280, 7), row(280, 300, null)];
  data.alignmentFindings = [{ startM: 200, endM: 280, notes: 'Parking hold' }];
  const t = withRoadWidth(track, aerialWidthSource(track, data, route), route);
  expect(requestedRoadWidthAt(t, 0).width).toBeCloseTo(12, 8);
  expect(requestedRoadWidthAt(t, 25).width).toBeCloseTo(12, 8);
  expect(requestedRoadWidthAt(t, 270).width).toBeCloseTo(7, 8);
});
it('rejects an owner pinch incompatible with the adjacent mandated holds rather than raising it', () => {
  const data = evidence();
  data.resolved = [row(0, 100, 10), { ...row(100, 110, 5), source: 'owner' }, row(110, 300, 10)];
  data.alignmentFindings = [{ startM: 80, endM: 180, notes: 'Old concern' }];
  expect(() => aerialWidthSource(track, data, route)).toThrow(/owner/);
});
it('labels taper-limited flare values as estimates rather than measured knots', () => {
  const data = evidence();
  data.resolved = [row(0, 100, 10), row(100, 110, 18), row(110, 300, 10)];
  const source = aerialWidthSource(track, data, route);
  const peak = source.knots.find((k) => k.atM === 105)!;
  expect(peak.widthM).toBeLessThan(18);
  expect(peak.source).toContain('taper-limited');
  expect(peak.basis).toBe('estimate');
  expect(peak.confidence).toBe('low');
});
