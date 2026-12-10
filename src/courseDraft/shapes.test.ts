import { describe, expect, it } from 'vitest';
import { compileShape, draftShape, shapeInput } from '../test/courseShapes';
import { parseSource } from './source';
import { resample } from './resample';
import { validateCourse } from '../track/course';

describe('new course shapes through GPX, road.json, game.json and buildTrack', () => {
  it('compiles a flat criterium without inventing a climb or a KOM', () => {
    expect(() => parseSource(shapeInput('criterium').source)).not.toThrow();
    const { course, game, draft } = draftShape('criterium', 10);
    expect(draft.lapRealM).toBe(1100);
    expect(draft.lapGameM).toBe(draft.geometry!.length);
    expect(game.pieces.some((p) => p.kind === 'kom')).toBe(false);
    expect(game.decisive).toBeNull();
    expect(game.card.facts).not.toContain('KOM');
    expect(() => validateCourse(course)).not.toThrow();
  });
  it('keeps an open route endpoint even when it falls between road samples', () => {
    const road = resample(
      [
        { lat: 0, lon: 0, ele: 0 },
        { lat: 0.002, lon: 0, ele: 19 },
      ],
      100,
      true,
    );
    expect(road.points.at(-1)).toMatchObject({ lat: 0.002, lon: 0, ele: 19, m: road.length_m });
  });
  it('keeps the 100 km point-to-point ring open and its full elevation range', () => {
    const { output, road, track, game } = compileShape('point-to-point');
    expect(game.outlineClosed).toBe(false);
    const ring = JSON.parse(output['ring.json']!);
    expect(ring.shape).toBe('point-to-point');
    expect(ring.source).toBe('compiled');
    expect(ring.lapM).toBe(road.length_m);
    expect(ring.points[0][2]).toBe(0);
    expect(ring.points.at(-1)[2]).toBe(0);
    expect(ring.climbM).toBeGreaterThan(1850);
    expect(track.length).toBe(19050);
  });
});

it('builds the default compiled criterium without a test-only scale override', () => {
  expect(() => compileShape('criterium', 10)).not.toThrow();
});

it('assembles the out-and-back with one turnaround and matching elevations on both legs', () => {
  const { route } = shapeInput('out-and-back');
  expect(route).toHaveLength(3);
  expect(route[0]).toEqual(route[2]);
  const { road, draft, track } = compileShape('out-and-back');
  expect(
    draft.corners.some((c) => Math.abs(c.realM - 5000) <= 100 && Math.abs(c.turnDeg) >= 170),
  ).toBe(true);
  expect(track.samples.every((s) => Object.values(s).every(Number.isFinite))).toBe(true);
  expect(road.points.find((p) => p.m === 2500)!.ele).toBe(
    road.points.find((p) => p.m === 7500)!.ele,
  );
});

it('records the 1,900 m climb before compression and keeps sectors contiguous', () => {
  const { road, draft, track } = compileShape('point-to-point');
  const ascent = road.points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.max(0, p.ele - road.points[i]!.ele), 0);
  expect(ascent).toBeCloseTo(1900, 0);
  expect(draft.lapRealM).toBe(100000);
  expect(draft.lapGameM).toBe(19050);
  expect(track.samples.at(-1)!.x).not.toBeCloseTo(track.samples[0]!.x);
  expect(draft.sectors[0]!.gameEnd).toBe(draft.sectors[1]!.gameStart);
});

it('returns the out-and-back game road to its start without circuit closure bending', () => {
  const { track } = compileShape('out-and-back');
  const a = track.samples[0]!;
  const b = track.samples.at(-1)!;
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(10);
});

it('preserves each right-angle corner on the short criterium', () => {
  const { draft } = draftShape('criterium');
  expect(
    draft.corners.filter((c) => Math.abs(c.turnDeg) >= 75 && Math.abs(c.turnDeg) <= 105),
  ).toHaveLength(6);
});

it('preserves the criterium hairpin before distance sampling', () => {
  expect(draftShape('criterium').draft.corners.some((c) => Math.abs(c.turnDeg) >= 170)).toBe(true);
});

it('keeps the criterium closed and within its compiled curvature cap', () => {
  const { track } = compileShape('criterium', 10);
  const peak = Math.max(...track.samples.map((s) => Math.abs(s.curvature)));
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(1 / 4);
  expect(track.samples.at(-1)).toMatchObject({ x: track.samples[0]!.x, z: track.samples[0]!.z });
});

it.each([
  { length: 900, corners: 4 as const },
  { length: 1800, corners: 16 as const },
])('retains $corners right-angle corners on a $length m criterium', (variant) => {
  const { draft } = draftShape('criterium', 10, variant);
  expect(
    draft.corners.filter((c) => Math.abs(c.turnDeg) >= 75 && Math.abs(c.turnDeg) <= 105),
  ).toHaveLength(variant.corners);
});

it('omits automatic road-race kite and feed pieces on a criterium', () => {
  expect(
    draftShape('criterium').game.pieces.filter((p) => p.kind === 'kite' || p.kind === 'feed'),
  ).toEqual([]);
});

it('retains the first 90-degree turn locally in the compiled game road', () => {
  const { track } = compileShape('criterium', 10);
  const turn = track.samples
    .filter((s) => s.s >= 75 && s.s < 175)
    .reduce((sum, s) => sum + s.curvature * track.step, 0);
  expect((Math.abs(turn) * 180) / Math.PI).toBeGreaterThanOrEqual(75);
});

it('exports finite corner speeds and an explicit slow, separated turnaround', () => {
  const crit = draftShape('criterium');
  expect(crit.game.corners).toEqual(crit.draft.corners);
  expect(
    crit.draft.corners.every((c) => Number.isFinite(c.targetSpeed) && c.targetSpeed! > 0),
  ).toBe(true);
  const { game, track, course, output } = compileShape('out-and-back');
  expect(JSON.parse(output['ring.json']!).shape).toBe('out-and-back');
  expect(course.loop).toBeUndefined();
  const turn = game.corners!.find((c) => Math.abs(c.turnDeg) >= 170)!;
  expect(turn.targetSpeed).toBeLessThanOrEqual(5);
  const a = track.samples[20]!;
  const b = track.samples.at(-21)!;
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(track.roadWidth);
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(10);
});

it('describes the precise shape rules instead of road compression in its report', () => {
  const { output } = draftShape('criterium');
  expect(output['report.md']).toContain('mapped streets retain their established scale');
  expect(output['report.md']).not.toContain('0.123');
});
