import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BANNER_MS, PACING_MS, POLICY } from './calloutPolicy';

describe('the callout policy', () => {
  it('has a row for every pop-up the game can raise, and none for one it cannot', () => {
    const source = readFileSync(new URL('./raceEffects.ts', import.meta.url), 'utf8');
    const raised = new Set([...source.matchAll(/\bsay\(\s*'(\w+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual(Object.keys(POLICY).sort());
  });

  it('keeps every banner under 1.2 s, and the spacing longer than a banner', () => {
    expect(BANNER_MS).toBeLessThan(1200);
    expect(PACING_MS).toBeGreaterThan(BANNER_MS);
  });

  it('lets no message wait longer than it could still be news', () => {
    for (const row of Object.values(POLICY)) {
      expect(row.expiryMs).toBeGreaterThan(0);
      expect(row.expiryMs).toBeLessThan(PACING_MS);
    }
  });

  it("gives the ghost cups' one explanation of a race time to wait out a run of banners", () => {
    // It is said once a race; on a short phone a toast waits for every BIG, and one toast shows
    // at a time. Dropped, it is never said again, and it stays true while the player leads.
    expect(POLICY.cupLeft.expiryMs).toBeGreaterThanOrEqual(4 * BANNER_MS);
  });

  it('is BIG for another rider only on the prime row (a prime winner is named to the player)', () => {
    const anyRider = Object.entries(POLICY)
      .filter(([, row]) => 'bigForAnyRider' in row)
      .map(([key]) => key);
    expect(anyRider).toEqual(['prime']);
  });

  it("animates in and out over the banner's time: style.css `pop` lasts BANNER_MS", () => {
    const css = readFileSync(new URL('../ui/style.css', import.meta.url), 'utf8');
    const seconds = [...css.matchAll(/animation:\s*pop\s+([\d.]+)s/g)].map((m) => Number(m[1]));
    expect(seconds).toEqual([BANNER_MS / 1000]);
  });
});
