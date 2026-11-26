import { describe, expect, it } from 'vitest';
import {
  finishLine,
  lapLength,
  nextAhead,
  occurrences,
  pieces,
  raceDistance,
  SLICE_COURSE,
  validateCourse,
  type CourseDefinition,
} from './index';
import { loopCourse } from './loopCourse';

describe('the slice course', () => {
  it('is one lap of 2000 m with the numbers the game has always had', () => {
    expect(SLICE_COURSE.laps).toBe(1);
    expect(lapLength(SLICE_COURSE)).toBe(2000);
    expect(raceDistance(SLICE_COURSE)).toBe(2000);
    expect(occurrences(SLICE_COURSE, 'feed').map((f) => [f.start, f.handUp, f.end])).toEqual([
      [0, 150, 300],
    ]);
    expect(occurrences(SLICE_COURSE, 'kom').map((k) => k.at)).toEqual([1100]);
    expect(occurrences(SLICE_COURSE, 'kite').map((k) => k.at)).toEqual([1585]);
    expect(finishLine(SLICE_COURSE).at).toBe(1985);
    expect(pieces(SLICE_COURSE, 'cup').map((c) => [c.at, c.d])).toEqual([
      [430, 2.6],
      [760, 0.9],
      [985, 2.2],
      [1560, 1.0],
      [1770, 2.7],
    ]);
    expect(pieces(SLICE_COURSE, 'bales').map((b) => [b.from, b.to, b.side])).toEqual([
      [1220, 1450, 1],
      [1660, 1900, -1],
    ]);
  });

  it('is a valid course', () => {
    expect(() => validateCourse(SLICE_COURSE)).not.toThrow();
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
      validateCourse(bad({ pieces: [...base.pieces, { kind: 'kom', id: 'far', at: 401 }] })),
    ).toThrow(/within one lap/);
    expect(() =>
      validateCourse(bad({ pieces: [...base.pieces, { kind: 'kom', id: 'nan', at: NaN }] })),
    ).toThrow(/within one lap/);
  });
  it('wants a feed zone in order, and exactly one finish', () => {
    const backwards = { kind: 'feed', id: 'x', start: 50, handUp: 20, end: 60 } as const;
    expect(() => validateCourse(bad({ pieces: [...base.pieces, backwards] }))).toThrow(/order/);
    expect(() => validateCourse(bad({ pieces: [] }))).toThrow(/finish/);
  });
});
