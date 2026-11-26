import { describe, expect, it } from 'vitest';
import { LEAD_HOLD, createLeadTracker } from './leadChanges';

/** Feeds one rider-positions sample per 0.1 s: each row is where the riders are. */
function run(rows: readonly number[][], dt = 0.1) {
  const tracker = createLeadTracker();
  rows.forEach((s, i) => tracker.update(i * dt, s));
  return tracker;
}

describe('lead changes', () => {
  it('counts nothing while the same rider leads, and the opening leader is not a change', () => {
    const t = run(Array.from({ length: 30 }, (_, i) => [10 + i, 5 + i]));
    expect(t.changes).toBe(0);
  });

  it('counts a new leader who holds the front for 0.5 s', () => {
    // rider 1 goes in front at step 5 and stays there
    const rows = Array.from({ length: 20 }, (_, i) => (i < 5 ? [10, 5] : [10, 15]));
    const t = run(rows);
    expect(t.changes).toBe(1);
    expect(t.where).toEqual([15]);
  });

  it('does not count a lead held for less than 0.5 s (two riders side by side flicker)', () => {
    const rows = Array.from({ length: 30 }, (_, i) => (i >= 5 && i < 9 ? [10, 15] : [20, 5]));
    expect(run(rows).changes).toBe(0);
  });

  it('counts each time the lead really changes hands, A to B to A', () => {
    const a = [20, 5];
    const b = [5, 20];
    const rows = [...Array(10).fill(a), ...Array(10).fill(b), ...Array(10).fill(a)];
    expect(run(rows as number[][]).changes).toBe(2);
  });

  it('a challenger that is overtaken before the hold is up resets the clock', () => {
    // B leads 0.4 s, A retakes for 0.1 s, B leads again for 0.4 s: neither stint reaches 0.5 s.
    const a = [20, 5];
    const b = [5, 20];
    const rows = [
      ...Array(5).fill(a),
      ...Array(4).fill(b),
      a,
      ...Array(4).fill(b),
      ...Array(5).fill(a),
    ];
    expect(run(rows as number[][]).changes).toBe(0);
    expect(LEAD_HOLD).toBe(0.5);
  });

  it('stops counting when closed', () => {
    const tracker = createLeadTracker();
    tracker.update(0, [20, 5]);
    tracker.close();
    for (let i = 1; i < 20; i++) tracker.update(i * 0.1, [5, 20]);
    expect(tracker.changes).toBe(0);
  });
});
