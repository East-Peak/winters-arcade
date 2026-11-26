import { describe, expect, it } from 'vitest';
import { unexpectedEnds } from './compare';
import { FIXTURES } from './fixtures';
import { recordFixture } from './record';
import { writeGoldens } from './store';

/**
 * Regeneration is deliberate: `npm run golden:update` sets GOLDEN_UPDATE and runs only this
 * file. A plain `npm test` skips it, so a golden is never rewritten by accident.
 */
describe.skipIf(process.env.GOLDEN_UPDATE !== '1')('recording the goldens', () => {
  it('writes every fixture and the manifest, and refuses a race that was not ridden', () => {
    const goldens = FIXTURES.map((fixture) => ({ fixture, golden: recordFixture(fixture) }));
    const problems = goldens.flatMap(({ fixture, golden }) => unexpectedEnds(fixture, golden));
    expect(problems).toEqual([]);
    writeGoldens(goldens.map(({ golden }) => golden));
  });
});
