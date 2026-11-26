import { describe, expect, it } from 'vitest';
import { claimVoice, START_GAP } from './voicePool';

describe('claiming a voice from a pool', () => {
  it('takes the voice that has been idle longest, at the time asked', () => {
    expect(claimVoice([1, 0.2, 0.5], 2)).toEqual({ index: 1, at: 2 });
  });

  it('never asks a voice to start at or before its last start (Tone throws on that)', () => {
    const claim = claimVoice([3], 2);
    expect(claim.index).toBe(0);
    expect(claim.at).toBeGreaterThan(3);
    expect(claim.at).toBeCloseTo(3 + START_GAP, 9);
    // …nor at exactly the same moment.
    expect(claimVoice([2], 2).at).toBeCloseTo(2 + START_GAP, 9);
  });

  it('prefers a voice that is free to bumping one that is not', () => {
    expect(claimVoice([3, 0.1], 2)).toEqual({ index: 1, at: 2 });
  });

  it('with every voice booked later, uses the one booked least far ahead', () => {
    const claim = claimVoice([5, 3, 4], 2);
    expect(claim.index).toBe(1);
    expect(claim.at).toBeCloseTo(3 + START_GAP, 9);
  });

  it('copes with a pool that has never been used', () => {
    expect(claimVoice([-Infinity, -Infinity], 0.5)).toEqual({ index: 0, at: 0.5 });
  });
});
