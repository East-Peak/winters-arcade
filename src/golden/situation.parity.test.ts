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

/** The fixtures in which the field was, at some sample, in more than one group. */
const split = new Set<string>();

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
    // It looked at a real race: plenty of samples.
    expect(sampled).toBeGreaterThan(50);
    if (manyGroups > 0) split.add(fixture.id);
  });

  // Not only a single bunch, as a whole: every fixture used to split at some sample. With twelve riders
  // and the catch-up help from 0.45 s two of the 36 never do (competent-varied and legal-rider-default
  // stay in one group from start to finish), so the claim is about the set, and it holds for 34 of 36.
  it('looked at real races: all but two of the fixtures split into groups at some sample', () => {
    expect(split.size).toBeGreaterThanOrEqual(FIXTURES.length - 2);
  });
});
