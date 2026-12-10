import { describe, expect, it } from 'vitest';
import { roadWidthAt } from './roadWidth';
import { withRoadWidth, type WidthSource } from '../courseDraft/roadWidth';
import { buildCompiledCourse } from './courses/compiled';
import game from '../../courses-src/cats-hill-classic/out/game.json';
import road from '../../courses-src/cats-hill-classic/out/road.json';
import type { CompiledGame } from './courses/compiled';
import type { Track } from './types';

const route = {
  id: 'test-route',
  sha256: 'a'.repeat(64),
  frameSha256: 'b'.repeat(64),
  direction: 'forward' as const,
  startAnchor: 'line',
  lengthM: 200,
};
const knot = (atM: number, widthM: number, offsetM = 0) => ({
  atM,
  widthM,
  offsetM,
  basis: 'estimate' as const,
  confidence: 'low' as const,
  source: 'lap-sheet',
});
const source = (): WidthSource => ({
  schema: 1,
  route,
  knots: [knot(0, 10), knot(50, 10), knot(100, 6, 2), knot(150, 10), knot(200, 10)],
});
const original = buildCompiledCourse('cats-hill-classic', game as CompiledGame, road).build(3);
const track = (): Track => ({
  ...original,
  length: 300,
  course: {
    ...original.course,
    sectors: [
      { ...original.course.sectors[0]!, realStartM: 0, realEndM: 75, gameStart: 0, gameEnd: 150 },
      {
        ...original.course.sectors[0]!,
        realStartM: 75,
        realEndM: 200,
        gameStart: 150,
        gameEnd: 300,
      },
    ],
  },
});

describe('per-position road width', () => {
  it('returns the identical track when source is absent, with exact legacy edges', () => {
    const t = track();
    expect(withRoadWidth(t, undefined, route)).toBe(t);
    expect(roadWidthAt(t, -100)).toEqual({ width: 7, offset: 0, left: -3.5, right: 3.5 });
    expect(roadWidthAt({ ...t, roadWidth: 8 }, 10).width).toBe(8);
  });
  it('keeps physical width, smoothstep and one-sided edges through nonuniform compression', () => {
    const t = withRoadWidth(track(), source(), route);
    expect(roadWidthAt(t, 100)).toEqual({ width: 10, offset: 0, left: -5, right: 5 });
    expect(roadWidthAt(t, 150)).toEqual({ width: 8, offset: 1, left: -3, right: 5 });
    expect(roadWidthAt(t, 180)).toEqual({ width: 6, offset: 2, left: -1, right: 5 });
    // 62.5 real m is 125 game m: smoothstep(0.25)=0.15625, not linear.
    expect(roadWidthAt(t, 125).width).toBe(9.375);
    expect(roadWidthAt(t, 165).width).toBe(6.625);
  });
  it('wraps negative and multi-lap positions continuously at the seam', () => {
    const t = withRoadWidth(track(), source(), route);
    for (const s of [-600, -175, 0, 125, 300, 725])
      expect(roadWidthAt(t, s)).toEqual(roadWidthAt(t, s + 900));
    expect(roadWidthAt(t, 300)).toEqual(roadWidthAt(t, 0));
  });
  it('takes an immutable copy and leaves centerline samples and minimap inputs unchanged', () => {
    const s = source(),
      base = track();
    const t = withRoadWidth(base, s, route);
    s.knots[1]!.widthM = 99;
    expect(roadWidthAt(t, 100).width).toBe(10);
    expect(t.samples).toBe(base.samples);
    expect(t.course).toBe(base.course);
    expect(t.realHeadings).toBe(base.realHeadings);
    expect(Object.isFrozen(t.widthProfile)).toBe(true);
    expect(Object.isFrozen(t.widthProfile!.knots[0])).toBe(true);
  });
  it('rejects profiles on road races', () => {
    const t = track();
    expect(() =>
      withRoadWidth(
        { ...t, course: { ...t.course, id: 'road', kind: 'road' } } as Track,
        source(),
        route,
      ),
    ).toThrow(/criterium/);
  });
  it.each(['id', 'sha256', 'frameSha256', 'direction', 'startAnchor', 'lengthM'] as const)(
    'rejects stale route %s',
    (key) => {
      const s = source();
      const changed = { ...route, [key]: key === 'lengthM' ? 201 : 'changed' };
      expect(() => withRoadWidth(track(), s, changed as typeof route)).toThrow(/route/);
    },
  );
  it.each([
    [
      'empty',
      (s: WidthSource) => {
        s.knots = [];
      },
    ],
    [
      'one knot',
      (s: WidthSource) => {
        s.knots = [knot(0, 7)];
      },
    ],
    [
      'duplicate',
      (s: WidthSource) => {
        s.knots[1]!.atM = 0;
      },
    ],
    [
      'unordered',
      (s: WidthSource) => {
        s.knots[1]!.atM = 110;
      },
    ],
    [
      'missing start',
      (s: WidthSource) => {
        s.knots[0]!.atM = 1;
      },
    ],
    [
      'missing end',
      (s: WidthSource) => {
        s.knots[4]!.atM = 199;
      },
    ],
    [
      'zero',
      (s: WidthSource) => {
        s.knots[1]!.widthM = 0;
      },
    ],
    [
      'negative',
      (s: WidthSource) => {
        s.knots[1]!.widthM = -1;
      },
    ],
    [
      'NaN',
      (s: WidthSource) => {
        s.knots[1]!.widthM = NaN;
      },
    ],
    [
      'infinite offset',
      (s: WidthSource) => {
        s.knots[1]!.offsetM = Infinity;
      },
    ],
    [
      'seam width',
      (s: WidthSource) => {
        s.knots[4]!.widthM = 9;
      },
    ],
    [
      'seam offset',
      (s: WidthSource) => {
        s.knots[4]!.offsetM = 1;
      },
    ],
    [
      'missing evidence',
      (s: WidthSource) => {
        s.knots[1]!.source = '';
      },
    ],
    [
      'unknown field',
      (s: WidthSource) => {
        Object.assign(s.knots[1]!, { width: 8 });
      },
    ],
  ])('rejects %s', (_, change) => {
    const s = source();
    change(s);
    expect(() => withRoadWidth(track(), s, route)).toThrow(/width/);
  });
  it('rejects gaps, reversals and wrong extent in the real/game mapping', () => {
    for (const patch of [
      { realStartM: 76 },
      { gameStart: 151 },
      { realEndM: 74 },
      { gameEnd: 301 },
    ]) {
      const t = track();
      const sectors = [t.course.sectors[0]!, { ...t.course.sectors[1]!, ...patch }];
      expect(() =>
        withRoadWidth({ ...t, course: { ...t.course, sectors } }, source(), route),
      ).toThrow(/mapping/);
    }
  });
});

it('rejects unsafe narrow roads and abrupt edges including compressed tapers', () => {
  for (const knots of [
    [knot(0, 1), knot(200, 1)],
    [knot(0, 10), knot(1, 6), knot(200, 10)],
    [knot(0, 10), knot(1, 10, 3), knot(200, 10)],
  ])
    expect(() => withRoadWidth(track(), { ...source(), knots }, route)).toThrow(/width/);
  const t = track();
  const sectors = [
    { ...t.course.sectors[0]!, realStartM: 0, realEndM: 200, gameStart: 0, gameEnd: 10 },
  ];
  expect(() =>
    withRoadWidth({ ...t, length: 10, course: { ...t.course, sectors } }, source(), route),
  ).toThrow(/taper/);
});
