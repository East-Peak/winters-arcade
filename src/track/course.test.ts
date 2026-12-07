import { describe, expect, it } from 'vitest';
import {
  assertClosedLoop,
  buildTrack,
  DEFAULT_TRACK_CONFIG,
  loadTrack,
  type Track,
  type TrackSample,
  finishLine,
  firstOccurrence,
  lapLength,
  lapNumber,
  nextAhead,
  occurrences,
  pieces,
  raceDistance,
  courseDefinition,
  validateCourse,
  type CourseDefinition,
} from './index';
import profile from '../data/course-profile.json';
import { loopCourse, loopTrack } from '../test/loopCourse';

describe('the slice course', () => {
  it('is one lap of 2000 m with the numbers the game has always had', () => {
    expect(courseDefinition('slice').laps).toBe(1);
    expect(lapLength(courseDefinition('slice'))).toBe(2000);
    // The race ends at the line, which stands 15 m before the lap's end.
    expect(raceDistance(courseDefinition('slice'))).toBe(1985);
    expect(
      occurrences(courseDefinition('slice'), 'feed').map((f) => [f.start, f.handUp, f.end]),
    ).toEqual([[0, 150, 300]]);
    expect(occurrences(courseDefinition('slice'), 'kom').map((k) => k.at)).toEqual([1100]);
    expect(occurrences(courseDefinition('slice'), 'kite').map((k) => k.at)).toEqual([1585]);
    expect(finishLine(courseDefinition('slice')).at).toBe(1985);
    expect(pieces(courseDefinition('slice'), 'cup').map((c) => [c.at, c.d])).toEqual([
      [430, 2.6],
      [760, 0.9],
      [985, 2.2],
      [1450, 2.4],
      [1560, 1.0],
      [1770, 2.7],
    ]);
    expect(pieces(courseDefinition('slice'), 'bales').map((b) => [b.from, b.to, b.side])).toEqual([
      [1220, 1450, 1],
      [1660, 1900, -1],
    ]);
  });

  it('is a valid course', () => {
    expect(() => validateCourse(courseDefinition('slice'))).not.toThrow();
  });
});

describe('occurrences over laps', () => {
  const two = loopCourse(2);

  it('shows each set piece once a lap, in race distance, each with its own name', () => {
    const koms = occurrences(two, 'kom');
    expect(koms.map((k) => [k.occurrence, k.lap, k.at])).toEqual([
      ['kom-a#0', 0, 120],
      ['kom-b#0', 0, 330],
      ['kom-a#1', 1, 520],
      ['kom-b#1', 1, 730],
    ]);
    const feeds = occurrences(two, 'feed');
    expect(feeds.map((f) => [f.occurrence, f.handUp])).toEqual([
      ['feed-a#0', 40],
      ['feed-b#0', 230],
      ['feed-a#1', 440],
      ['feed-b#1', 630],
    ]);
    expect(new Set(occurrences(two, 'bales').map((b) => b.occurrence)).size).toBe(2);
  });

  it('counts the finish and the kite on the last lap only', () => {
    expect(occurrences(two, 'finish').map((f) => [f.occurrence, f.at])).toEqual([
      ['finish#1', 790],
    ]);
    expect(occurrences(two, 'kite').map((k) => k.at)).toEqual([700]);
    expect(finishLine(two).at).toBe(790);
    expect(finishLine(loopCourse(1)).at).toBe(390);
  });

  it('runs a race to the line, not to the end of the last lap', () => {
    expect(raceDistance(loopCourse(1))).toBe(390);
    expect(raceDistance(two)).toBe(790);
    expect(raceDistance(two)).toBe(finishLine(two).at);
  });

  it('counts the laps by the line: the first lap ends where the line stands, and the last holds the rest', () => {
    expect(lapNumber(two, 0)).toBe(1);
    expect(lapNumber(two, 389.9)).toBe(1);
    expect(lapNumber(two, 390)).toBe(2);
    expect(lapNumber(two, 790)).toBe(2);
    expect(lapNumber(two, 1200)).toBe(2);
    expect(lapNumber(loopCourse(1), 5000)).toBe(1);
    expect(lapNumber(loopCourse(3), 790)).toBe(3);
    expect(lapNumber(loopCourse(3), 789.9)).toBe(2);
  });

  it('finds the next showing of a kind ahead, across the seam', () => {
    expect(nextAhead(two, 'kom', 0)?.occurrence).toBe('kom-a#0');
    expect(nextAhead(two, 'kom', 120)?.occurrence).toBe('kom-b#0');
    expect(nextAhead(two, 'kom', 330)?.occurrence).toBe('kom-a#1');
    expect(nextAhead(two, 'kom', 730)).toBeUndefined();
  });
});

describe('validateCourse', () => {
  const base = loopCourse(1);
  const bad = (over: Partial<CourseDefinition>): CourseDefinition => ({ ...base, ...over });
  it('wants whole laps, at least one', () => {
    expect(() => validateCourse(bad({ laps: 0 }))).toThrow(/laps/);
    expect(() => validateCourse(bad({ laps: 1.5 }))).toThrow(/laps/);
  });
  it('wants every piece named once and within a lap', () => {
    const feed = base.pieces[0]!;
    expect(() => validateCourse(bad({ pieces: [...base.pieces, feed] }))).toThrow(/twice/);
    expect(() =>
      validateCourse(
        bad({ pieces: [...base.pieces, { kind: 'kom', id: 'far', at: 401, label: 'far' }] }),
      ),
    ).toThrow(/within one lap/);
    expect(() =>
      validateCourse(
        bad({ pieces: [...base.pieces, { kind: 'kom', id: 'nan', at: NaN, label: 'nan' }] }),
      ),
    ).toThrow(/within one lap/);
  });
  it('wants a feed zone in order, and exactly one finish', () => {
    const backwards = { kind: 'feed', id: 'x', start: 50, handUp: 20, end: 60 } as const;
    expect(() => validateCourse(bad({ pieces: [...base.pieces, backwards] }))).toThrow(/order/);
    expect(() => validateCourse(bad({ pieces: [] }))).toThrow(/finish/);
  });
});

describe('a course owns its start and its free lesson', () => {
  const slice = courseDefinition('slice');
  it('holds the slice start values and lesson windows', () => {
    expect(slice.start).toEqual({ speed: 17, leaderS: 26, rowGap: 3.4, legs: 0.75 });
    // The feed zone's end, and the end of its first announcement window (hand-up plus half length).
    expect(slice.lesson).toEqual({ freeUntil: 300, quietUntil: 175 });
  });
  it('refuses a start with no legs, or a lesson that runs off the lap', () => {
    expect(() => validateCourse({ ...slice, start: { ...slice.start, legs: 0 } })).toThrow(/legs/);
    expect(() => validateCourse({ ...slice, start: { ...slice.start, legs: 1.2 } })).toThrow(
      /legs/,
    );
    expect(() => validateCourse({ ...slice, lesson: { freeUntil: 2500, quietUntil: 0 } })).toThrow(
      /lesson/,
    );
    expect(() => validateCourse({ ...slice, lesson: { freeUntil: 100, quietUntil: -1 } })).toThrow(
      /lesson/,
    );
  });
});

describe('validateCourse: the kite and the laps', () => {
  const base = loopCourse(1);
  it('wants the kite before the finish', () => {
    const kite = base.pieces.find((p) => p.kind === 'kite')!;
    const late = {
      ...base,
      pieces: base.pieces.map((p) => (p === kite ? { ...kite, at: 391 } : p)),
    };
    expect(() => validateCourse(late)).toThrow(/kite/);
    expect(() => validateCourse(base)).not.toThrow();
  });
});

describe('a course of several laps wants a closed loop', () => {
  it('accepts a track whose end meets its start', () => {
    expect(() => assertClosedLoop(loopTrack(2))).not.toThrow();
  });
  it('rejects one whose end is far from its start, or points another way', () => {
    const t = loopTrack(2);
    const last = t.samples.length - 1;
    const moved = (edit: Partial<TrackSample>): Track => ({
      ...t,
      samples: t.samples.map((s, i) => (i === last ? { ...s, ...edit } : s)),
    });
    expect(() => assertClosedLoop(moved({ x: 5 }))).toThrow(/closed/);
    expect(() => assertClosedLoop(moved({ y: 5 }))).toThrow(/closed/);
    expect(() => assertClosedLoop(moved({ heading: t.samples[last]!.heading + 0.5 }))).toThrow(
      /closed/,
    );
  });
  it('is not asked of a one-lap course', () => {
    const slice = loadTrack('slice');
    expect(() => assertClosedLoop(slice)).not.toThrow();
  });
  it('is asked of a one-lap course that says it is a circuit', () => {
    const slice = loadTrack('slice');
    const circuit = { ...slice, course: { ...slice.course, loop: { hold: [0, 0] as const } } };
    expect(() => assertClosedLoop(circuit)).toThrow(/closed/);
  });
  it('is asked when a track is built', () => {
    const twoLaps = {
      ...DEFAULT_TRACK_CONFIG,
      course: { ...DEFAULT_TRACK_CONFIG.course, laps: 2 },
    };
    expect(() => buildTrack(profile.points, twoLaps)).toThrow(/closed/);
  });
});

describe('asking for the first showing of a kind', () => {
  it('gives it, or says which kind the course lacks', () => {
    expect(firstOccurrence(courseDefinition('slice'), 'kom').at).toBe(1100);
    const noKom = {
      ...courseDefinition('slice'),
      pieces: courseDefinition('slice').pieces.filter((p) => p.kind !== 'kom'),
    };
    expect(() => firstOccurrence(noKom, 'kom')).toThrow(/no kom/);
  });
});
