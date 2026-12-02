import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { BALE_LENGTH, baleSpans, COURSE_SHIFT, STACK_GAP, STACKS, wallAt } from './baleSpans';
import { PERSON_SCALE } from './personBody';
import { planBaleRows } from './baleRows';
import { sceneryFor } from './sceneryRecipes';

const track = loadTrack('winters');

describe('where the bale stacks stand', () => {
  const spans = baleSpans(track);

  it('has one span to a row, at its sharpest bend, about 15 m long, well inside the row', () => {
    expect(spans.map((s) => [s.row.from, s.row.to, s.side])).toEqual([
      [3520, 3750, 1],
      [3960, 4200, -1],
    ]);
    for (const s of spans) {
      expect(s.to - s.from).toBeCloseTo((STACKS - 1) * STACK_GAP + BALE_LENGTH + COURSE_SHIFT, 6);
      expect(s.from).toBeGreaterThan(s.row.from);
      expect(s.to).toBeLessThan(s.row.to);
    }
  });

  it('covers the very bales the renderer draws, and no others', () => {
    const rows = planBaleRows(track, sceneryFor(track.course), 4.2);
    rows.forEach((row, i) => {
      for (const bale of row.bales) {
        expect(bale.s).toBeGreaterThanOrEqual(spans[i]!.from);
        expect(bale.s).toBeLessThanOrEqual(spans[i]!.to);
      }
    });
  });

  it('are straw bales at the riders scale (a rider-size person is 1.72 times a real one), stacks touching and not overlapping', () => {
    expect(BALE_LENGTH).toBeCloseTo(PERSON_SCALE, 6);
    expect(STACK_GAP).toBeGreaterThanOrEqual(BALE_LENGTH);
    // The upper course is set half a bale along.
    expect(COURSE_SHIFT).toBeCloseTo(BALE_LENGTH / 2, 6);
  });

  it('covers the very ends of every bale drawn, upper course included, to the metre', () => {
    const rows = planBaleRows(track, sceneryFor(track.course), 4.2);
    rows.forEach((row, i) => {
      const along = row.bales.map((bale) => bale.along);
      expect(Math.min(...along) - BALE_LENGTH / 2).toBeCloseTo(spans[i]!.from, 6);
      expect(Math.max(...along) + BALE_LENGTH / 2).toBeCloseTo(spans[i]!.to, 6);
    });
  });

  it('says bale inside a span, rail along the rest of a row, nothing outside the rows', () => {
    for (const s of spans) {
      expect(wallAt(track, s.centre)).toBe('bale');
      expect(wallAt(track, s.from + 0.01)).toBe('bale');
      expect(wallAt(track, s.to - 0.01)).toBe('bale');
      expect(wallAt(track, s.from - 1)).toBe('rail');
      expect(wallAt(track, s.to + 1)).toBe('rail');
      expect(wallAt(track, s.row.from + 1)).toBe('rail');
      expect(wallAt(track, s.row.to - 1)).toBe('rail');
    }
    expect(wallAt(track, 100)).toBeNull();
    expect(wallAt(track, 3800)).toBeNull();
  });
});
