import { describe, expect, it } from 'vitest';
import { draftReduction, strongestDraft } from './draft';
import { TUNING } from './tuning';

const { minGap, maxGap, maxReduction } = TUNING.draft;

describe('draftReduction', () => {
  it('is the full reduction at the minimum gap and 0 at the maximum', () => {
    expect(draftReduction(minGap, 0)).toBeCloseTo(maxReduction, 12);
    expect(draftReduction(maxGap, 0)).toBeCloseTo(0, 12);
  });
  it('is 0 just inside the minimum gap and just beyond the maximum', () => {
    expect(draftReduction(minGap - 0.0001, 0)).toBe(0);
    expect(draftReduction(maxGap + 0.0001, 0)).toBe(0);
  });
  it('is linear between the bounds', () => {
    expect(draftReduction((minGap + maxGap) / 2, 0)).toBeCloseTo(maxReduction / 2, 12);
  });
  it('requires |lateral| < maxLateral (strict, either side)', () => {
    const { maxLateral } = TUNING.draft;
    expect(draftReduction(3, maxLateral)).toBe(0);
    expect(draftReduction(3, -maxLateral)).toBe(0);
    expect(draftReduction(3, maxLateral - 0.0001)).toBeGreaterThan(0);
    expect(draftReduction(3, -(maxLateral - 0.0001))).toBeGreaterThan(0);
  });
  it('is monotonic non-increasing in gap and never above the maximum', () => {
    let prev = Infinity;
    for (let g = minGap; g <= maxGap; g += 0.01) {
      const r = draftReduction(g, 0);
      expect(r).toBeLessThanOrEqual(prev + 1e-12);
      expect(r).toBeLessThanOrEqual(maxReduction + 1e-12);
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
