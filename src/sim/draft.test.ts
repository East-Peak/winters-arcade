import { describe, expect, it } from 'vitest';
import { draftReduction, strongestDraft } from './draft';

describe('draftReduction', () => {
  it('is 0.30 at exactly 1.5 m and 0 at exactly 8 m', () => {
    expect(draftReduction(1.5, 0)).toBeCloseTo(0.3, 12);
    expect(draftReduction(8, 0)).toBeCloseTo(0, 12);
  });
  it('is 0 just inside 1.5 m and just beyond 8 m', () => {
    expect(draftReduction(1.4999, 0)).toBe(0);
    expect(draftReduction(8.0001, 0)).toBe(0);
  });
  it('is linear between the bounds', () => {
    expect(draftReduction(4.75, 0)).toBeCloseTo(0.15, 12);
  });
  it('requires |lateral| < 0.8 (strict, either side)', () => {
    expect(draftReduction(3, 0.8)).toBe(0);
    expect(draftReduction(3, -0.8)).toBe(0);
    expect(draftReduction(3, 0.7999)).toBeGreaterThan(0);
    expect(draftReduction(3, -0.7999)).toBeGreaterThan(0);
  });
  it('is monotonic non-increasing in gap and never above 0.30', () => {
    let prev = Infinity;
    for (let g = 1.5; g <= 8; g += 0.01) {
      const r = draftReduction(g, 0);
      expect(r).toBeLessThanOrEqual(prev + 1e-12);
      expect(r).toBeLessThanOrEqual(0.3 + 1e-12);
      prev = r;
    }
  });
  it('honours a tuning override', () => {
    const t = { minGap: 1, maxGap: 5, maxLateral: 1, maxReduction: 0.5 };
    expect(draftReduction(1, 0, t)).toBeCloseTo(0.5, 12);
  });
});

describe('strongestDraft', () => {
  const self = { s: 100, d: 1 };
  it('picks the best rider ahead and reports its index', () => {
    const others = [
      { s: 110, d: 1 }, // gap 10: out of range
      { s: 102, d: 1 }, // gap 2
      { s: 104, d: 1 }, // gap 4
    ];
    const r = strongestDraft(self, others);
    expect(r.leaderIndex).toBe(1);
    expect(r.reduction).toBeCloseTo(draftReduction(2, 0), 12);
  });
  it('ignores riders behind or level', () => {
    const r = strongestDraft(self, [
      { s: 98, d: 1 },
      { s: 100, d: 1 },
    ]);
    expect(r).toEqual({ reduction: 0, leaderIndex: null });
  });
  it('returns null leader for empty or out-of-lateral input', () => {
    expect(strongestDraft(self, [])).toEqual({ reduction: 0, leaderIndex: null });
    expect(strongestDraft(self, [{ s: 103, d: 2 }]).leaderIndex).toBeNull();
  });
  it('does not mutate inputs and breaks ties by lowest index', () => {
    const others = Object.freeze([
      Object.freeze({ s: 103, d: 1 }),
      Object.freeze({ s: 103, d: 1 }),
    ]);
    const frozenSelf = Object.freeze({ ...self });
    expect(strongestDraft(frozenSelf, others).leaderIndex).toBe(0);
  });
});
