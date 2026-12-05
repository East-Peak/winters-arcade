import { describe, expect, it } from 'vitest';
import { gridAcross, gridSpot } from './grid';

const START = { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 };
const spots = (count: number) =>
  Array.from({ length: count }, (_, slot) => gridSpot(slot, count, START));

describe('the start grid', () => {
  it('is the staggered file it always was for the six: one rider a row, left then right', () => {
    expect(gridAcross(6, START)).toBe(1);
    spots(6).forEach((spot, slot) => {
      expect(spot.s).toBe(26 - slot * 3.4);
      expect(spot.d).toBe(slot % 2 === 0 ? 1.3 : 2.3);
    });
  });

  it('keeps the file for as long as it fits behind the leader (eight riders)', () => {
    expect(gridAcross(8, START)).toBe(1);
    expect(gridAcross(9, START)).toBe(2);
  });

  it('lines twelve up in rows of two and twenty in rows of three', () => {
    expect(gridAcross(12, START)).toBe(2);
    expect(gridAcross(20, START)).toBe(3);
    expect(new Set(spots(12).map((p) => p.s)).size).toBe(6);
    expect(new Set(spots(20).map((p) => p.s)).size).toBe(7);
  });

  it.each([6, 8, 10, 12, 14, 16, 18, 20])('puts nobody behind the line of %i', (count) => {
    const all = spots(count);
    expect(all[0]?.s).toBe(START.leaderS);
    for (const spot of all) expect(spot.s).toBeGreaterThanOrEqual(0);
  });

  it.each([12, 20])(
    'gives every one of %i riders room: in the lane, clear of the others',
    (count) => {
      const all = spots(count);
      all.forEach((a, i) => {
        expect(a.d).toBeGreaterThanOrEqual(0.7);
        expect(a.d).toBeLessThanOrEqual(3.3);
        all.forEach((b, j) => {
          if (i >= j) return;
          const apart = Math.abs(a.s - b.s) >= 3.4 - 1e-9 || Math.abs(a.d - b.d) >= 0.9 - 1e-9;
          expect(apart, `slots ${i} and ${j}`).toBe(true);
        });
      });
    },
  );

  it('fills the front row first, slot by slot', () => {
    const all = spots(20);
    for (let slot = 1; slot < all.length; slot++) {
      expect(all[slot]!.s).toBeLessThanOrEqual(all[slot - 1]!.s);
    }
  });
});
