import { describe, expect, it } from 'vitest';
import { toGpx } from '../courseRoute/route';
import type { GameCourseData } from './adapt';
import type { Draft } from './compile';
import { runDraft } from './run';
import type { RoadFile } from './types';
import { compileShape, draftShape, shapeInput } from '../test/courseShapes';
import { compileGeometry, sampleGeometry } from './geometry';
import { buildCompiledTrack } from './build';
import { parseSource } from './source';

describe.each(['criterium', 'out-and-back'] as const)('%s geometry', (shape) => {
  it('moves continuously at unit speed with no corner teleports', () => {
    const { game, road } = draftShape(shape);
    const samples = sampleGeometry(
      game.geometry!,
      road.points,
      game.geometry!.length / Math.ceil(game.geometry!.length),
    );
    for (const [i, p] of samples.entries()) {
      if (!i) continue;
      const a = samples[i - 1]!;
      expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeLessThanOrEqual(1.00001);
      expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeGreaterThan(0.99);
    }
  });
  it('rejects a geometry/course length mismatch', () => {
    const { road, game, course } = draftShape(shape);
    const sectors = course.sectors.map((s) => ({ ...s, gameEnd: s.gameEnd + 5 }));
    expect(() =>
      buildCompiledTrack(road, game, { course: { ...course, sectors }, step: 5, roadWidth: 7 }),
    ).toThrow();
  });
});

it('keeps the crowded and seam corners continuous', () => {
  for (const corners of [4, 16] as const) {
    const { game, road } = draftShape('criterium', 10, {
      length: corners === 4 ? 900 : 1800,
      corners,
    });
    const samples = sampleGeometry(
      game.geometry!,
      road.points,
      game.geometry!.length / Math.ceil(game.geometry!.length),
    );
    for (let i = 1; i < samples.length; i++) {
      expect(
        Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.z - samples[i - 1]!.z),
      ).toBeLessThanOrEqual(1.00001);
    }
  }
});

it('rejects a mislabeled out-and-back that does not retrace its route', () => {
  const { road } = draftShape('out-and-back');
  const vertices = road.vertices!.map((v, i) => (i === 2 ? { ...v, lat: v.lat + 0.01 } : v));
  expect(() => compileGeometry({ ...road, vertices }, false, 10000)).toThrow(/retrace/);
});

it('rejects contradictory shape and closed metadata', () => {
  const { source } = shapeInput('criterium');
  expect(() => parseSource({ ...source, route: { ...source.route, closed: false } })).toThrow();
});

it('needs no scale override and exposes slow hairpin targets', () => {
  const { track, game } = compileShape('criterium', 40);
  expect(track.length).toBe(game.geometry!.length);
  expect(
    game.corners!.filter((c) => Math.abs(c.turnDeg) >= 170).every((c) => c.targetSpeed! <= 5),
  ).toBe(true);
});

it('keeps a 179-degree hairpin local in either direction', () => {
  const degree = (Math.PI * 6371008.8) / 180;
  for (const sign of [-1, 1]) {
    const xy = [
      [0, 0],
      [100, 0],
      [0, sign * 1.745],
      [-100, sign * 1.745],
      [-100, -100],
      [0, -100],
      [0, 0],
    ];
    const points = xy.map(([x, y], i) => ({
      lon: x! / degree,
      lat: y! / degree,
      ele: 0,
      m: i * 100,
    }));
    const geometry = compileGeometry(
      { points, vertices: points, length_m: 600, step_m: 100 },
      true,
      600,
    );
    const samples = sampleGeometry(geometry, points, 1);
    expect(Math.max(...samples.map((p) => p.x))).toBeLessThan(150);
    expect(Math.min(...samples.map((p) => p.x))).toBeGreaterThan(-150);
    for (let i = 1; i < samples.length; i++)
      expect(
        Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.z - samples[i - 1]!.z),
      ).toBeLessThanOrEqual(1.00001);
  }
});

it('keeps the mapped scale and fractional fitted lap of a 1,101 m criterium', () => {
  const { game, road, course } = draftShape('criterium', 1, { length: 1101, corners: 4 });
  const track = buildCompiledTrack(road, game, { course, step: 5, roadWidth: 7 });
  expect(track.length).toBe(game.geometry!.length);
  expect(track.samples.at(-1)!.s).toBeCloseTo(game.geometry!.length, 8);
  expect(track.step).toBeLessThanOrEqual(5);
});

it('places every corner target on the center of its compiled arc', () => {
  const { game } = draftShape('criterium', 1, { length: 1800, corners: 16 });
  for (const corner of game.corners!) {
    let at = 0;
    const arc = game.geometry!.pieces.find((piece) => {
      const center = at + piece.length / 2;
      at += piece.length;
      if (corner.realM === 0) return piece === game.geometry!.pieces[0];
      return piece.curvature !== 0 && Math.abs(center - corner.gameM) < 0.001;
    });
    expect(arc).toBeDefined();
    expect(corner.targetSpeed! ** 2 * Math.abs(arc!.curvature)).toBeLessThanOrEqual(3.001);
  }
});

it('keeps successive nearly reversed turns on a bounded separated line', () => {
  const degree = (Math.PI * 6371008.8) / 180;
  const xy = [
    [0, 0],
    [100, 0],
    [0, 1.745],
    [100, 1.745],
    [150, 100],
    [-100, 100],
    [0, 0],
  ];
  const points = xy.map(([x, y], i) => ({
    lon: x! / degree,
    lat: y! / degree,
    ele: 0,
    m: i * 100,
  }));
  const geometry = compileGeometry(
    { points, vertices: points, length_m: 600, step_m: 100 },
    true,
    600,
  );
  const samples = sampleGeometry(geometry, points, 1);
  expect(Math.max(...samples.map((p) => Math.hypot(p.x, p.z)))).toBeLessThan(250);
  for (let i = 1; i < samples.length; i++)
    expect(
      Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.z - samples[i - 1]!.z),
    ).toBeLessThanOrEqual(1.00001);
});

it('rejects a corner whose offset intersection cannot fit its neighboring segments', () => {
  const degree = (Math.PI * 6371008.8) / 180;
  const points = [
    [0, 0],
    [10, 0],
    [0.18, 1.91],
    [-20, 30],
    [0, 0],
  ].map(([x, y], i) => ({
    lon: x! / degree,
    lat: y! / degree,
    ele: 0,
    m: i * 10,
  }));
  expect(() =>
    compileGeometry({ points, vertices: points, length_m: 40, step_m: 10 }, true, 40),
  ).toThrow(/room/);
});

it('reports unamplified grades for the 1:1 out-and-back geometry', () => {
  const { game } = draftShape('out-and-back');
  expect(game.sectors.every((s) => s.gradeScale === 1)).toBe(true);
});

it('allows dense straight route vertices without mistaking lane width for a long miter', () => {
  const degree = (Math.PI * 6371008.8) / 180;
  const x = [0, 5, 10, 15, 20, 15, 10, 5, 0];
  const points = x.map((v, i) => ({ lon: v / degree, lat: 0, ele: 0, m: i * 5 }));
  expect(() =>
    compileGeometry({ points, vertices: points, length_m: 40, step_m: 5 }, false, 40),
  ).not.toThrow();
});

it('does not stretch the mapped streets to conceal the distance lost while rounding corners', () => {
  const degree = (Math.PI * 6371008.8) / 180;
  const points = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
    [0, 0],
  ].map(([x, y], i) => ({
    lon: x! / degree,
    lat: y! / degree,
    ele: 0,
    m: i * 100,
  }));
  const road = { points, vertices: points, length_m: 400, step_m: 100 };
  const geometry = compileGeometry(road, true, 400, true);
  const eastStraight = geometry.pieces.find(
    (p) => p.curvature === 0 && Math.abs(p.heading) < 1e-6,
  )!;
  const reference = compileGeometry(road, true, 400);
  const oldStraight = reference.pieces.find(
    (p) => p.curvature === 0 && Math.abs(p.heading) < 1e-6,
  )!;
  expect(eastStraight.x).toBeCloseTo(oldStraight.x, 6);
  expect(geometry.length).toBeCloseTo(
    geometry.pieces.reduce((sum, p) => sum + p.length, 0),
    8,
  );
});

describe('a closed loop whose seam lies in the middle of a straight', () => {
  // A 300 x 200 m rectangle, counter-clockwise, starting 0.8 m off the middle of the bottom edge:
  // the surveyed seam is never a perfectly straight vertex, so it carries a sliver of turn.
  const seamLoop = () => {
    const { source, route } = shapeInput('criterium');
    const xy = [
      [150, 0.8],
      [300, 0],
      [300, 200],
      [0, 200],
      [0, 0],
    ] as const;
    const degree = (Math.PI * 6371008.8) / 180;
    const points = [...xy, xy[0]].map(([x, y]) => ({ lat: y / degree, lon: x / degree, ele: 0 }));
    const length = 300 + 200 + 300 + 200 + 2 * 0.8;
    const course = {
      ...source,
      route: { ...source.route, lapLength: length },
      finish: { ...source.finish, at: length },
      feedZone: { ...source.feedZone, at: length / 4 },
      sections: [{ ...source.sections[0]!, from: 0, to: length }],
    };
    void route;
    const output = runDraft({
      courseJson: course,
      route: { kind: 'gpx', text: toGpx(points) },
      hashes: { route: 'synthetic', course: 'synthetic' },
    });
    return {
      game: JSON.parse(output['game.json']!) as GameCourseData,
      draft: JSON.parse(output['draft.json']!) as Draft,
      road: JSON.parse(output['road.json']!) as RoadFile,
    };
  };

  it('starts game meter 0 at the route seam, not at the exit of the previous corner', () => {
    const { game, road } = seamLoop();
    const samples = sampleGeometry(
      game.geometry!,
      road.points,
      game.geometry!.length / Math.ceil(game.geometry!.length),
    );
    const xs = samples.map((p) => p.x);
    // The lane offset is symmetric, so the middle of the bottom straight is the middle of the loop.
    expect(samples[0]!.x).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 0);
    expect(Math.abs(samples[0]!.heading - Math.PI / 2)).toBeLessThan(0.02);
  });

  it('puts every corner where the sector mapping puts its real meter', () => {
    const { draft, game } = seamLoop();
    const scale = draft.lapGameM / draft.lapRealM;
    expect(draft.corners).toHaveLength(4);
    for (const corner of game.corners!)
      expect(Math.abs(corner.gameM - corner.realM * scale)).toBeLessThan(4);
  });

  it('keeps the loop closed, heading-continuous and the same length', () => {
    const { game, road } = seamLoop();
    const length = game.geometry!.length;
    expect(game.geometry!.pieces.reduce((sum, p) => sum + p.length, 0)).toBeCloseTo(length, 8);
    const samples = sampleGeometry(game.geometry!, road.points, length / Math.ceil(length));
    for (let i = 1; i < samples.length; i++) {
      expect(
        Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.z - samples[i - 1]!.z),
      ).toBeLessThanOrEqual(1.00001);
      expect(Math.abs(samples[i]!.heading - samples[i - 1]!.heading)).toBeLessThan(0.1);
    }
    expect(samples.at(-1)!.x).toBeCloseTo(samples[0]!.x, 6);
  });
});
