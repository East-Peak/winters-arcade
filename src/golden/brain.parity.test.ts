import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { referenceAiControl } from '../test/reference/aiControlV1';
import { FIXTURES } from './fixtures';
import { runFixture } from './run';
import { sliceTrack } from '../lab/play';

/*
 * The rider brains are a port, not a change: every AI rider's control, on every step of every
 * golden fixture, must equal what the old `aiControl` (frozen in src/test/reference) gives for
 * the same race. `controls` is what `fieldControls` really handed the step.
 */

const track = sliceTrack();

describe('the AI controls, on every golden fixture', () => {
  it.each(FIXTURES)('$id: every rider, every step, as the frozen aiControl gives it', (fixture) => {
    const different: string[] = [];
    let compared = 0;
    runFixture(fixture, {
      onStep: ({ step, before, controls }) => {
        for (let i = 1; i < before.riders.length; i++) {
          compared++;
          if (!isDeepStrictEqual(controls[i], referenceAiControl(i, before, track))) {
            if (different.length < 5) different.push(`step ${step} rider ${i}`);
          }
        }
      },
    });
    expect(different).toEqual([]);
    expect(compared).toBeGreaterThan(1000);
  });
});
