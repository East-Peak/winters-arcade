import { describe, expect, it } from 'vitest';
import { createGapHistory, TREND_MIN_CHANGE_S, TREND_WINDOW_S } from './trend';

/** Feed one rider's gap at 10 samples a second from t0, `gapAt(t)` seconds. */
function feed(
  h: ReturnType<typeof createGapHistory>,
  from: number,
  to: number,
  gapAt: (t: number) => number,
  kit = 1,
): void {
  for (let t = from; t <= to + 1e-9; t += 0.1) h.record(kit, t, gapAt(t));
}

describe('gap trend', () => {
  it('uses a 3 s window and a 0.3 s change', () => {
    expect(TREND_WINDOW_S).toBe(3);
    expect(TREND_MIN_CHANGE_S).toBe(0.3);
  });

  it('says nothing until a full window of history exists', () => {
    const h = createGapHistory();
    feed(h, 0, 2.5, (t) => -3 + t); // a gap shrinking fast, but only 2.5 s seen
    expect(h.trend(1)).toBe('steady');
  });

  it('calls a shrinking gap closing, behind you or ahead of you', () => {
    const behind = createGapHistory();
    feed(behind, 0, 6, (t) => -5 + 0.2 * t); // 0.6 s shorter over 3 s
    expect(behind.trend(1)).toBe('closing');
    const ahead = createGapHistory();
    feed(ahead, 0, 6, (t) => 8 - 0.2 * t);
    expect(ahead.trend(1)).toBe('closing');
  });

  it('calls a growing gap opening, behind you or ahead of you', () => {
    const behind = createGapHistory();
    feed(behind, 0, 6, (t) => -5 - 0.2 * t);
    expect(behind.trend(1)).toBe('opening');
    const ahead = createGapHistory();
    feed(ahead, 0, 6, (t) => 8 + 0.2 * t);
    expect(ahead.trend(1)).toBe('opening');
  });

  it('ignores a wobble under 0.3 s over the window', () => {
    const h = createGapHistory();
    feed(h, 0, 9, (t) => -4 + 0.08 * t); // 0.24 s over 3 s
    expect(h.trend(1)).toBe('steady');
  });

  it('does not call a gap closing just because speeds wobble: only the gap itself counts', () => {
    const h = createGapHistory();
    feed(h, 0, 9, (t) => -4 + 0.1 * Math.sin(t * 6));
    expect(h.trend(1)).toBe('steady');
  });

  it('follows the gap as it actually was 3 s ago, not a running average', () => {
    const h = createGapHistory();
    feed(h, 0, 3, () => -6); // steady
    feed(h, 3.1, 6, (t) => -6 + (t - 3)); // then closes 1 s a second
    expect(h.trend(1)).toBe('closing');
    feed(h, 6.1, 12, () => -3); // and holds
    expect(h.trend(1)).toBe('steady');
  });

  it('is steady when a rider passes (the sign flips)', () => {
    const h = createGapHistory();
    feed(h, 0, 4, (t) => 1.5 - t); // 3 s ago ahead of you, now behind
    expect(h.trend(1)).toBe('steady');
  });

  it('forgets a rider whose gap is not a number, and starts again', () => {
    const h = createGapHistory();
    feed(h, 0, 6, (t) => -5 + 0.2 * t);
    h.record(1, 6.1, Number.NaN);
    expect(h.trend(1)).toBe('steady');
  });

  it('starts over when the race clock goes backwards (a new race)', () => {
    const h = createGapHistory();
    feed(h, 0, 6, (t) => -5 + 0.2 * t);
    h.record(1, 0.5, -5);
    expect(h.trend(1)).toBe('steady');
  });

  it('keeps each rider apart, and clear() drops them all', () => {
    const h = createGapHistory();
    feed(h, 0, 6, (t) => -5 + 0.2 * t, 1);
    feed(h, 0, 6, () => -5, 2);
    expect(h.trend(1)).toBe('closing');
    expect(h.trend(2)).toBe('steady');
    h.clear();
    expect(h.trend(1)).toBe('steady');
  });

  it('holds a bounded history over a long race', () => {
    const h = createGapHistory();
    feed(h, 0, 600, (t) => -5 + 0.01 * t);
    expect(h.size(1)).toBeLessThan(80);
  });
});
