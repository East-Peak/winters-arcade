import { describe, expect, it } from 'vitest';
import { realRoots } from '../lab/overrides';
import { courseDefinition } from '../track/courses';
import { CALM } from '../sim';
import { divergences, unexpectedEnds } from './compare';
import { fixturesFor, WINTERS_FIXTURES, WINTERS_WIND_FIXTURES, type Fixture } from './fixtures';
import { CHECKPOINT_EVERY, recordFixture } from './record';
import { configFingerprint, pinProblems, readGolden, readManifest, vitestVersion } from './store';

/**
 * The full lap in the wind, held to exact equality like the calm sets. Each fixture names its
 * wind. The calm sets (the slice's and winters-v1) are not touched: they keep proving that calm
 * air changed nothing.
 */
const pinned = (): string[] =>
  pinProblems(readManifest('winters-wind'), {
    node: process.version,
    vitest: vitestVersion(),
    configFingerprint: configFingerprint(realRoots(), courseDefinition('winters')),
  });

describe('golden races on the full lap in the wind', () => {
  it('are recorded for exactly the fixtures there are, on the winters course, in their own folder', () => {
    const manifest = readManifest('winters-wind');
    expect(manifest.course).toBe('winters');
    expect(manifest.goldenVersion).toBe('winters-v2-wind');
    expect(manifest.checkpointEvery).toBe(CHECKPOINT_EVERY);
    expect(manifest.fixtures).toEqual(WINTERS_WIND_FIXTURES.map((f) => f.id));
    expect(fixturesFor('winters-wind')).toBe(WINTERS_WIND_FIXTURES);
    expect(fixturesFor('winters')).toBe(WINTERS_FIXTURES);
  });

  it('name a real wind each, one of the three the course has', () => {
    const real = courseDefinition('winters').winds.map((o) => o.wind);
    for (const f of WINTERS_WIND_FIXTURES) {
      expect(f.wind, f.id).toBeDefined();
      expect(
        real.some((w) => w.from === f.wind?.from && w.speed === f.wind?.speed),
        f.id,
      ).toBe(true);
    }
    expect(new Set(WINTERS_WIND_FIXTURES.map((f) => f.wind?.speed)).size).toBeGreaterThan(1);
  });

  it('are exact only on the pinned Node and Vitest, with the recorded numbers', () => {
    expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
  });

  it('are not the calm races: a wind moves the whole race', () => {
    const calm = recordFixture({ ...(WINTERS_WIND_FIXTURES[0] as Fixture), wind: CALM });
    expect(divergences(readGolden('competent-prevailing', 'winters-wind'), calm)).not.toEqual([]);
  });

  describe.each(WINTERS_WIND_FIXTURES)('$id', (fixture) => {
    it('rides the same race, step for step', () => {
      expect(pinned(), 'the goldens cannot be compared here').toEqual([]);
      const fresh = recordFixture(fixture);
      expect(unexpectedEnds(fixture, fresh)).toEqual([]);
      expect(divergences(readGolden(fixture.id, 'winters-wind'), fresh)).toEqual([]);
    });
  });
});
