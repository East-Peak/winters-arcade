import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { Control } from '../game/types';
import { referenceAiControl } from '../test/reference/aiControlV1';
import { FIXTURES } from './fixtures';
import { runFixture } from './run';
import { courseTrack } from '../lab/play';

/*
 * What this proves: the steer and the attack of every AI rider are still the v1 policy's. It
 * retires when Goal B adds memory and hysteresis to the brains (then the controls may differ
 * from the old policy on purpose). Steering and attacking are a port, not a change: every AI rider's steer and action, on every
 * step of every golden fixture, must equal what the old `aiControl` (frozen in src/test/reference)
 * gives for the same race. `controls` is what `fieldControls` really handed the step. Braking is
 * the one thing the brains add (`cap`), so it is the one field this leaves out: it is not in the
 * old control, and the braking tests hold it.
 */

const track = courseTrack('slice');

describe('the AI steer and attack against the v1 policy, on every golden fixture', () => {
  it.each(FIXTURES)('$id: every rider, every step, as the frozen aiControl gives it', (fixture) => {
    const different: string[] = [];
    let compared = 0;
    runFixture(fixture, {
      onStep: ({ step, before, controls }) => {
        for (let i = 1; i < before.riders.length; i++) {
          compared++;
          const { steer, action } = controls[i] as Control;
          const ridden = { steer, action };
          if (!isDeepStrictEqual(ridden, referenceAiControl(i, before, track))) {
            if (different.length < 5) different.push(`step ${step} rider ${i}`);
          }
        }
      },
    });
    expect(different).toEqual([]);
    expect(compared).toBeGreaterThan(1000);
  });
});
