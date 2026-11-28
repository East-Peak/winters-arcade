import { describe, expect, it } from 'vitest';
import { unexpectedEnds } from './compare';
import { updateCourseFromEnv } from './course';
import { fixturesFor } from './fixtures';
import { recordFixture } from './record';
import { writeGoldens } from './store';

/**
 * Regeneration is deliberate: `npm run golden:update` sets GOLDEN_UPDATE and runs only this
 * file. A plain `npm test` skips it, so a golden is never rewritten by accident. It records
 * the goldens of one course: GOLDEN_COURSE=winters (a slice update is refused: the slice is never re-recorded).
 */
describe.skipIf(process.env.GOLDEN_UPDATE !== '1')('recording the goldens', () => {
  it('writes every fixture and the manifest, and refuses a race that was not ridden', () => {
    const course = updateCourseFromEnv();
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
