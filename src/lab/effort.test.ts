import { describe, expect, it } from 'vitest';
import { playRace } from './play';
import { raceSeed } from './plan';

describe('effort pays, statistically', () => {
  /** Share of 120 paired races in which the competent bot, dropped 4 s at the summit, is back. */
  function backRate(flags: { noPush?: boolean; noBoost?: boolean }): number {
    let back = 0;
    const n = 120;
    for (let i = 0; i < n; i++) {
      const record = playRace({
        seed: raceSeed(1, i),
        persona: 'competent',
        drop: { seconds: 4, at: 'summit' },
        flags,
      });
      if (record.drop?.backWithin) back++;
    }
    return back / n;
  }

  // One scripted drop is chaotic: across chase shapes the gain from pushing swings from about
  // -2 m to +25 m, so rules.test can only say the dropped rider closes most of the gap. Over
  // paired seeds the effect is large and steady (51 % against 15 % in the reviewer's
  // measurement of the round-2 commit; 52 % against 12 % over these 120 seeds), and that is what "effort pays" means.
  // Twelve riders (the release): 22.5 % against 0.8 % (1 of 120), 21.7 points. With the bunch twice the size a
  // rider dropped 4 s at the summit gets back far less often with any effort (it was 5.8 points with the catch-up
  // help starting at 0.8 s), so the bar is 15 points, and effort must be what does it: without it, almost never.
  it('gets back more often with push and boosts than with neither, by at least 15 points', () => {
    const withEffort = backRate({});
    const without = backRate({ noPush: true, noBoost: true });
    expect(withEffort - without).toBeGreaterThanOrEqual(0.15);
    expect(without).toBeLessThan(0.05);
  }, 60_000);
});
