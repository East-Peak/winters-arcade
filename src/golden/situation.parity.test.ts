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
    runFixture(fixture, {
      onStep: ({ step, after }) => {
        if (step !== 1 && step % SAMPLE_EVERY !== 0) return;
        sampled++;
        const now = raceSituation(after, track);
        if (!isDeepStrictEqual(now, referenceSituation(after, track))) different.push(step);
      },
    });
    expect(different).toEqual([]);
    // It looked at a real race: plenty of samples.
    expect(sampled).toBeGreaterThan(50);
  });

  // Not only a single bunch, as a whole: every fixture used to split at some sample. With twelve riders
  // and the catch-up help from 0.45 s two never do (competent-varied and legal-rider-default stay in one
  // group from start to finish): the claim is about the set, and the two are named, so a third one that
  // stops splitting, or one of these two that starts, is seen.
  it('looked at real races: every fixture but competent-varied and legal-rider-default splits into groups at some sample', () => {
    const oneBunch = FIXTURES.filter((fixture) => {
      let manyGroups = 0;
      runFixture(fixture, {
        onStep: ({ step, after }) => {
          if (step !== 1 && step % SAMPLE_EVERY !== 0) return;
          if (raceSituation(after, track).groups.length > 1) manyGroups++;
        },
      });
      return manyGroups === 0;
    }).map((fixture) => fixture.id);
    expect(oneBunch).toEqual(['competent-varied', 'legal-rider-default']);
  }, 120_000);
});
