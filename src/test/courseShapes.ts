/** Synthetic routes only; no shipped course data or race targets. */
import { assemble, toGpx, type Elevated } from '../courseRoute/route';
import { runDraft } from '../courseDraft/run';
import type { Draft } from '../courseDraft/compile';
import type { GameCourseData } from '../courseDraft/adapt';
import type { CourseSource } from '../courseDraft/source';
import type { RoadFile } from '../courseDraft/types';
import { buildTrack } from '../track/build';
import type { CourseDefinition } from '../track/course';

const DEGREE_M = (Math.PI * 6371008.8) / 180;
const point = (x: number, y: number, ele = 0): Elevated => ({
  lat: y / DEGREE_M,
  lon: x / DEGREE_M,
  ele,
});
export type CourseShape = 'criterium' | 'out-and-back' | 'point-to-point';

export function shapeInput(shape: CourseShape, criterium?: { length: number; corners: 4 | 16 }) {
  let route =
    shape === 'criterium'
      ? [
          [125, 0],
          [250, 0],
          [250, 250],
          [0, 250],
          [0, 125],
          [-50, 125],
          [0, 125],
          [0, 0],
          [125, 0],
        ].map(([x, y]) => point(x!, y!))
      : shape === 'out-and-back'
        ? assemble([point(0, 0), point(5000, 0, 100)], 'out-and-back')
        : [point(0, 0), point(50000, 0, 1900), point(100000, 0)];
  if (criterium) {
    const xy: [number, number][] = [
      [0, 0],
      [300, 0],
      [300, 200],
    ];
    if (criterium.corners === 16) {
      for (let x = 300; x > 0; x -= 100)
        xy.push([x - 25, 200], [x - 25, 100], [x - 75, 100], [x - 75, 200], [x - 100, 200]);
    } else xy.push([0, 200]);
    xy.push([0, 0]);
    const perimeter = xy
      .slice(1)
      .reduce((sum, [x, y], i) => sum + Math.hypot(x - xy[i]![0], y - xy[i]![1]), 0);
    route = xy.map(([x, y]) =>
      point((x * criterium.length) / perimeter, (y * criterium.length) / perimeter),
    );
  }
  const length =
    shape === 'criterium' ? (criterium?.length ?? 1100) : shape === 'out-and-back' ? 10000 : 100000;
  const flat = shape === 'criterium';
  const source: CourseSource = {
    schema: 1,
    id: shape,
    units: 'meters',
    sources: { synthetic: 'Synthetic geometry' },
    route: {
      file: 'route.gpx',
      track: 'lap',
      lapLength: length,
      direction: 'forward',
      closed: shape !== 'point-to-point',
      source: 'synthetic',
    },
    start: { name: 'Start', at: 0, source: 'synthetic' },
    finish: { name: 'Finish', at: length, source: 'synthetic' },
    feedZone: { name: 'Feed', at: length / 4, source: 'synthetic' },
    sections: flat
      ? [{ id: 'flat', name: 'Flat', from: 0, to: length, kind: 'rolling', source: 'synthetic' }]
      : [
          { id: 'up', name: 'Ascent', from: 0, to: length / 2, kind: 'climb', source: 'synthetic' },
          {
            id: 'down',
            name: 'Descent',
            from: length / 2,
            to: length,
            kind: 'descent',
            source: 'synthetic',
          },
        ],
    climbs: flat
      ? []
      : [
          {
            id: 'hill',
            name: 'Hill',
            foot: 0,
            summit: length / 2,
            main: true,
            source: 'synthetic',
          },
        ],
    landmarks: [],
    junctions: [],
    overrides: [],
    water: [],
    event: {
      name: 'Synthetic race',
      promoter: 'Test club',
      place: 'Test course',
      since: '',
      link: '',
      source: 'synthetic',
    },
  };
  return { source, route };
}

export function draftShape(
  shape: CourseShape,
  laps = 1,
  criterium?: { length: number; corners: 4 | 16 },
) {
  const { source, route } = shapeInput(shape, criterium);
  const output = runDraft({
    courseJson: source,
    route: { kind: 'gpx', text: toGpx(route) },
    hashes: { route: 'synthetic', course: 'synthetic' },
  });
  const road = JSON.parse(output['road.json']!) as RoadFile;
  const game = JSON.parse(output['game.json']!) as GameCourseData;
  const draft = JSON.parse(output['draft.json']!) as Draft;
  const course: CourseDefinition = {
    // The engine's ID union is for shipped courses; the test supplies all data itself.
    id: 'slice',
    labels: {
      stage: game.stage,
      blurb: game.blurb,
      choice: { name: 'TEST', length: 'TEST' },
      card: game.card,
    },
    start: { speed: 17, leaderS: 10, rowGap: 2, legs: 1 },
    lesson: { freeUntil: 0, quietUntil: 0 },
    laps,
    ...(shape === 'criterium' ? { loop: {} } : {}),
    winds: [{ wind: { speed: 0, from: 0 }, weight: 1 }],
    sectors: game.sectors,
    pieces: game.pieces,
  };
  return { output, road, game, draft, course };
}

/** Test-only experiment, not a compiler policy: preserve the real lap length. */
export function compileShape(shape: CourseShape, laps = 1, uncompressed = false) {
  const data = draftShape(shape, laps);
  const scale = uncompressed ? data.draft.lapRealM / data.draft.lapGameM : 1;
  const course: CourseDefinition = !uncompressed
    ? data.course
    : {
        ...data.course,
        sectors: data.course.sectors.map((s) => ({
          ...s,
          gameStart: s.gameStart * scale,
          gameEnd: s.gameEnd * scale,
        })),
        pieces: data.course.pieces.map(
          (p) =>
            Object.fromEntries(
              Object.entries(p).map(([key, value]) =>
                ['at', 'from', 'to', 'start', 'handUp', 'end'].includes(key)
                  ? [key, (value as number) * scale]
                  : [key, value],
              ),
            ) as unknown as CourseDefinition['pieces'][number],
        ),
      };
  return {
    ...data,
    course,
    track: buildTrack(data.road.points, { course, step: 5, roadWidth: 7 }),
  };
}
