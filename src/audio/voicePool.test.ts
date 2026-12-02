import { describe, expect, it } from 'vitest';
import { claimVoice, CLAMP_MARGIN, startTracker, START_GAP } from './voicePool';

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

describe("a start tracker for single synths (the music Part's voices)", () => {
  it('passes a later time through untouched', () => {
    const t = startTracker();
    expect(t.next('bass', 1)).toBe(1);
    expect(t.next('bass', 2)).toBe(2);
  });

  it('pushes a time at or before the last start to just after it (a restarted loop meets a booked note)', () => {
    const t = startTracker();
    t.next('bass', 2);
    expect(t.next('bass', 1.95)).toBeCloseTo(2 + START_GAP, 9);
    expect(t.next('bass', 2.0005)).toBeCloseTo(2 + 2 * START_GAP, 9);
  });

  it("keeps each voice's history to itself", () => {
    const t = startTracker();
    t.next('kick', 5);
    expect(t.next('hat', 1)).toBe(1);
  });
});

/**
 * What Tone does with a start time: it clamps it up to the context's clock, then refuses it
 * unless it is strictly later than the source's last start ("Start time must be strictly
 * greater than previous start time"). A stalled main thread hands over several notes whose
 * times are all already past: clamped, they collapse onto one instant.
 */
function toneAccepts(starts: readonly number[], clock: number): boolean {
  let last = -Infinity;
  for (const wanted of starts) {
    const clamped = Math.max(wanted, clock);
    if (!(clamped > last)) return false;
    last = clamped;
  }
  return true;
}

describe("Tone's clamp to the context clock", () => {
  const stale = [4.0, 4.01, 4.02, 4.03]; // a stalled thread: all before the clock at 5
  const clock = 5;

  it('is the failure: guarding only against earlier starts lets stale notes collapse', () => {
    const t = startTracker();
    expect(
      toneAccepts(
        stale.map((at) => t.next('lead', at)),
        clock,
      ),
    ).toBe(false);
  });

  it('is met by flooring at the clock: stale notes come out strictly increasing, never behind it', () => {
    const t = startTracker();
    const out = stale.map((at) => t.next('lead', at, clock));
    expect(toneAccepts(out, clock)).toBe(true);
    expect(out[0]).toBe(clock + CLAMP_MARGIN);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(clock);
  });

  it('leaves a time that is still ahead of the clock alone', () => {
    const t = startTracker();
    expect(t.next('lead', 6, clock)).toBe(6);
  });

  it('holds for one-shot voices too', () => {
    const lastStarts = [5];
    const first = claimVoice(lastStarts, 4, clock);
    expect(first.at).toBeGreaterThan(clock);
    expect(toneAccepts([5, first.at], clock)).toBe(true);
    expect(claimVoice([-Infinity], 4, clock)).toEqual({ index: 0, at: clock + CLAMP_MARGIN });
  });
});

describe('a context clock that moves on between our read and the synth reading it', () => {
  /**
   * The audio clock runs on its own thread: it can tick over between the moment a note's start is
   * chosen (from one read of the clock) and the moment Tone clamps that start to the clock (a second
   * read). A start chosen as "now" is then clamped up to the later reading, and the next note, chosen
   * from that same later reading, lands on the very same instant.
   */
  const reads = [
    { chosen: 5.0, tone: 5.003 },
    { chosen: 5.003, tone: 5.003 },
    { chosen: 5.003, tone: 5.006 },
    { chosen: 5.006, tone: 5.006 },
  ];
  const stalePast = 4; // every note is already late (a stalled main thread)

  const accepted = (starts: readonly number[]): boolean => {
    let last = -Infinity;
    for (const [i, start] of starts.entries()) {
      const clamped = Math.max(start, reads[i]!.tone);
      if (!(clamped > last + 1e-6)) return false;
      last = clamped;
    }
    return true;
  };

  it('keeps the music synths apart: late notes are never lifted to an instant the clock can overtake', () => {
    const t = startTracker();
    expect(accepted(reads.map((r) => t.next('lead', stalePast, r.chosen)))).toBe(true);
  });

  it('keeps a one-shot voice apart too', () => {
    const starts: number[] = [-Infinity];
    const out = reads.map((r) => {
      const claim = claimVoice(starts, stalePast, r.chosen);
      starts[claim.index] = claim.at;
      return claim.at;
    });
    expect(accepted(out)).toBe(true);
  });
});
