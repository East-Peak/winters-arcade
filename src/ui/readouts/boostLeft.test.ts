import { describe, expect, it } from 'vitest';
import { BOOST_ENDING_SECONDS, NO_BOOST, readBoost, type BoostClock } from './boostLeft';

/** Feeds a run of `attackTimeLeft` samples through the reader, as the painter does each frame. */
function run(lefts: number[]): { clock: BoostClock; fraction: number; ending: boolean }[] {
  let clock = NO_BOOST;
  return lefts.map((left) => {
    const r = readBoost(clock, left);
    clock = r.clock;
    return { clock, fraction: r.fraction, ending: r.ending };
  });
}

describe('the boost time-left reading', () => {
  it('is empty and not ending when nothing burns', () => {
    const [r] = run([0]);
    expect(r).toMatchObject({ fraction: 0, ending: false });
  });

  it('is full at light-up and half at half time', () => {
    const [lit, half] = run([4, 2]);
    expect(lit!.fraction).toBe(1);
    expect(half!.fraction).toBeCloseTo(0.5, 10);
  });

  it('is 0 at the end, and a new boost starts full again', () => {
    const r = run([4, 0.5, 0, 6]);
    expect(r[2]!.fraction).toBe(0);
    expect(r[3]!.fraction).toBe(1);
  });

  it('jumps back to its new fraction when a stack resets the time', () => {
    // 4 s boost, 1 s left, then a stack lifts the time to 4 s: full again, then drains from there.
    const r = run([4, 1, 4, 2]);
    expect(r[2]!.fraction).toBe(1);
    expect(r[3]!.fraction).toBeCloseTo(0.5, 10);
  });

  it('measures a stack against its own length, not the first boost', () => {
    // 4 s boost with 3 s left; the stack sets 6 s (a longer scale): full, not above 1.
    const r = run([4, 3, 6, 3]);
    expect(r[2]!.fraction).toBe(1);
    expect(r[3]!.fraction).toBeCloseTo(0.5, 10);
  });

  it('never goes above 1 or below 0, even on odd input', () => {
    for (const r of run([5, 7, -1, Number.NaN, 3, 9, 0])) {
      expect(r.fraction).toBeGreaterThanOrEqual(0);
      expect(r.fraction).toBeLessThanOrEqual(1);
    }
  });

  it('says it is ending in the last second only', () => {
    const r = run([4, BOOST_ENDING_SECONDS + 0.01, BOOST_ENDING_SECONDS, 0.2, 0]);
    expect(r.map((x) => x.ending)).toEqual([false, false, true, true, false]);
  });
});
