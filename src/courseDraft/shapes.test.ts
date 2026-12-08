import { describe, expect, it } from 'vitest';
import { compileShape, draftShape, shapeInput } from '../test/courseShapes';
import { parseSource } from './source';
import { resample } from './resample';
import { validateCourse } from '../track/course';

describe('new course shapes through GPX, road.json, game.json and buildTrack', () => {
  it('compiles a flat criterium without inventing a climb or a KOM', () => {
    expect(() => parseSource(shapeInput('criterium').source)).not.toThrow();
    const { course, game, draft } = draftShape('criterium', 10);
    expect(draft.lapGameM).toBe(140);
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

// TODO: Decide criterium compression. Recommend 1:1 real/game distance, then tune corner sampling.
// The current 1.1 km route becomes 140 game meters, too short to close at a 60 m radius.
it.fails('builds the default compiled criterium without a test-only scale override', () => {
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

// TODO: Turnaround riding needs an explicit design. Recommend a separated, low-speed
// hairpin with a defined radius and no overlap between opposing traffic. The compiler sees
// the reversal, but capped integrated curvature does not bring the game road back home.
it.fails('returns the out-and-back game road to its start without circuit closure bending', () => {
  const { track } = compileShape('out-and-back');
  const a = track.samples[0]!;
  const b = track.samples.at(-1)!;
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(10);
});

// TODO: Recommend finer route sampling for criteriums and corner-local smoothing; do not
// change the shared 100 m / five-sample rules until corner radii and speeds are chosen.
it.fails('preserves each right-angle corner on the short criterium', () => {
  const { draft } = draftShape('criterium');
  expect(
    draft.corners.filter((c) => Math.abs(c.turnDeg) >= 75 && Math.abs(c.turnDeg) <= 105),
  ).toHaveLength(6);
});

it.fails('preserves the criterium hairpin through 100 m route sampling', () => {
  expect(draftShape('criterium').draft.corners.some((c) => Math.abs(c.turnDeg) >= 170)).toBe(true);
});

it('keeps the exploratory criterium rideable under the current curvature cap', () => {
  const { track } = compileShape('criterium', 10, true);
  const peak = Math.max(...track.samples.map((s) => Math.abs(s.curvature)));
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(1 / 60);
  expect(track.samples.at(-1)).toMatchObject({ x: track.samples[0]!.x, z: track.samples[0]!.z });
});

// TODO: The same corner-preservation decision must cover the small and crowded limits.
it.fails.each([
  { length: 900, corners: 4 as const },
  { length: 1800, corners: 16 as const },
])('retains $corners right-angle corners on a $length m criterium', (variant) => {
  const { draft } = draftShape('criterium', 10, variant);
  expect(
    draft.corners.filter((c) => Math.abs(c.turnDeg) >= 75 && Math.abs(c.turnDeg) <= 105),
  ).toHaveLength(variant.corners);
});

// TODO: Decide criterium furniture. Recommend a lap bell/countdown instead of the road-race
// kilometer kite, and no automatic feed zone. Today the 400 m kite is clamped to the start.
it.skip('omits automatic road-race kite and feed pieces on a criterium', () => {
  expect(
    draftShape('criterium').game.pieces.filter((p) => p.kind === 'kite' || p.kind === 'feed'),
  ).toEqual([]);
});

// TODO: Choose the playable corner radius and smoothing distance. A 100 m neighborhood
// around the first 90-degree corner should turn substantially, not spread across most of a lap.
it.fails('retains the first 90-degree turn locally in the exploratory game road', () => {
  const { track } = compileShape('criterium', 10, true);
  const turn = track.samples
    .filter((s) => s.s >= 75 && s.s < 175)
    .reduce((sum, s) => sum + s.curvature * track.step, 0);
  expect((Math.abs(turn) * 180) / Math.PI).toBeGreaterThanOrEqual(75);
});
