import { expect, it } from 'vitest';
import { draftShape } from '../test/courseShapes';
import { realToGame, gameToReal } from './mapping';

it('maps local route distances to fitted corners, including inside a source section', () => {
  const { draft } = draftShape('criterium', 1, { length: 1800, corners: 16 });
  for (const corner of draft.corners.filter((c) => c.realM > 0)) {
    expect(realToGame(draft.sectors, corner.realM)).toBeCloseTo(corner.gameM, 8);
    expect(gameToReal(draft.sectors, corner.gameM)).toBeCloseTo(corner.realM, 8);
  }
  expect(draft.sectors[0]!.gameStart).toBe(0);
  expect(draft.sectors.at(-1)!.gameEnd).toBe(draft.lapGameM);
});

it('splits a sharp seam arc around meter zero and keeps its corner target at zero', () => {
  const { draft } = draftShape('criterium', 1, { length: 1000, corners: 4 });
  const first = draft.geometry!.pieces[0]!;
  const last = draft.geometry!.pieces.at(-1)!;
  expect(first.curvature).not.toBe(0);
  expect(last.curvature).toBe(first.curvature);
  expect(last.length).toBeCloseTo(first.length, 8);
  expect(draft.corners.find((c) => c.realM === 0)!.gameM).toBe(0);
  expect(draft.finish.gameM).toBe(draft.lapGameM);
  const endHeading = last.heading + last.curvature * last.length;
  expect(Math.cos(endHeading)).toBeCloseTo(Math.cos(first.heading), 8);
  expect(last.x + (Math.cos(last.heading) - Math.cos(endHeading)) / last.curvature).toBeCloseTo(
    first.x,
    8,
  );
  expect(last.z - (Math.sin(endHeading) - Math.sin(last.heading)) / last.curvature).toBeCloseTo(
    first.z,
    8,
  );
});

it('keeps source sections whole in reports and review labels after mapping is subdivided', async () => {
  const { sectorRows, makeCard } = await import('./report');
  const { renderReview } = await import('./review');
  const { draft, road } = draftShape('criterium', 1, { length: 1800, corners: 16 });
  const uphill = { ...road, points: road.points.map((p) => ({ ...p, ele: p.m * 0.02 })) };
  const rows = sectorRows(uphill, draft.sectors);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.realMaxGrade).toBeCloseTo(0.02, 8);
  expect(makeCard(uphill, draft.sectors, draft.pieces).steepestGameGrade).toBeCloseTo(0.02, 8);
  expect(renderReview({ draft, road, flags: [] }).match(/class="badge"/g)).toHaveLength(1);
});

it('maps corners locally on an uneven out-and-back without subdividing every survey bend', async () => {
  const { shapeInput } = await import('../test/courseShapes');
  const { toGpx } = await import('../courseRoute/route');
  const { runDraft } = await import('./run');
  const { source } = shapeInput('criterium');
  const degree = (Math.PI * 6371008.8) / 180;
  const xy = [
    [0, 0],
    [100, 0],
    [100, 300],
    [1000, 300],
    [100, 300],
    [100, 0],
    [0, 0],
  ];
  const output = runDraft({
    courseJson: {
      ...source,
      kind: 'road',
      shape: 'out-and-back',
      route: { ...source.route, lapLength: 2600 },
      finish: { ...source.finish, at: 2600 },
      sections: [{ ...source.sections[0]!, to: 2600 }],
    },
    route: {
      kind: 'gpx',
      text: toGpx(xy.map(([x, y]) => ({ lon: x! / degree, lat: y! / degree, ele: 0 }))),
    },
    hashes: { course: 'synthetic', route: 'synthetic' },
  });
  const draft = JSON.parse(output['draft.json']!) as import('./compile').Draft;
  for (const corner of draft.corners)
    expect(realToGame(draft.sectors, corner.realM)).toBeCloseTo(corner.gameM, 8);
});

it('samples surveyed heights and grades at locally mapped non-flat route anchors', async () => {
  const { readFileSync } = await import('node:fs');
  const { buildCompiledCourse } = await import('../track/courses/compiled');
  const { sampleAt } = await import('../track/query');
  const game = JSON.parse(readFileSync('courses-src/nevada-city/out/game.json', 'utf8'));
  const road = JSON.parse(
    readFileSync('courses-src/nevada-city/out/road.json', 'utf8'),
  ) as import('./types').RoadFile;
  const track = buildCompiledCourse('nevada-city', game, road).build(1);
  const survey = (m: number) => {
    const i = road.points.findIndex((p) => p.m >= m);
    const b = road.points[Math.max(1, i)]!;
    const a = road.points[Math.max(1, i) - 1]!;
    const grade = (b.ele - a.ele) / (b.m - a.m);
    return { y: a.ele + grade * (m - a.m), grade };
  };
  expect(sampleAt(track, 676.894).y).toBeCloseTo(771.078, 2);
  for (const corner of game.corners) {
    const mapped = realToGame(game.sectors, corner.realM);
    expect(sampleAt(track, mapped).y).toBeCloseTo(survey(corner.realM).y, 1);
  }
  for (const sample of track.samples.slice(0, -1)) {
    const expected = survey(gameToReal(game.sectors, sample.s));
    expect(sample.y).toBeCloseTo(expected.y, 8);
    expect(sample.grade).toBeCloseTo(expected.grade, 8);
  }
});
