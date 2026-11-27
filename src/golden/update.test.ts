import { describe, expect, it } from 'vitest';
import { unexpectedEnds } from './compare';
import { courseFromEnv } from './course';
import { fixturesFor } from './fixtures';
import { recordFixture } from './record';
import { writeGoldens } from './store';

/**
 * Regeneration is deliberate: `npm run golden:update` sets GOLDEN_UPDATE and runs only this
 * file. A plain `npm test` skips it, so a golden is never rewritten by accident. It records
 * the goldens of one course: GOLDEN_COURSE=winters (the slice when it is not set).
 */
describe.skipIf(process.env.GOLDEN_UPDATE !== '1')('recording the goldens', () => {
  it('writes every fixture and the manifest, and refuses a race that was not ridden', () => {
    const course = courseFromEnv();
    const goldens = fixturesFor(course).map((fixture) => ({
      fixture,
      golden: recordFixture(fixture),
    }));
    const problems = goldens.flatMap(({ fixture, golden }) => unexpectedEnds(fixture, golden));
    expect(problems).toEqual([]);
    writeGoldens(
      goldens.map(({ golden }) => golden),
      course,
    );
  });
});
