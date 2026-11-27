import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { FIXTURES } from './fixtures';
import { runFixture } from './run';
import { courseTrack } from '../lab/play';
import { referenceSituation } from '../test/reference/situationV1';
import { raceSituation } from '../game/situation';

/*
 * The HUD's view of the race must not move when it is rebuilt on the neutral race read.
 * `referenceSituation` is the old function, frozen; this holds the live one to exact equality
 * (every double, -0 and 0 told apart) with it, every SAMPLE_EVERY steps of every golden fixture.
 */

const SAMPLE_EVERY = 10;
const track = courseTrack('slice');

describe('the HUD situation, on every golden fixture', () => {
  it.each(FIXTURES)('$id reads exactly as the frozen reference does', (fixture) => {
    const different: number[] = [];
    let sampled = 0;
    let manyGroups = 0;
    runFixture(fixture, {
      onStep: ({ step, after }) => {
        if (step !== 1 && step % SAMPLE_EVERY !== 0) return;
        sampled++;
        const now = raceSituation(after, track);
        if (now.groups.length > 1) manyGroups++;
        if (!isDeepStrictEqual(now, referenceSituation(after, track))) different.push(step);
      },
    });
    expect(different).toEqual([]);
    // It looked at a real race: plenty of samples, and not only a single bunch.
    expect(sampled).toBeGreaterThan(50);
    expect(manyGroups).toBeGreaterThan(0);
  });
});
