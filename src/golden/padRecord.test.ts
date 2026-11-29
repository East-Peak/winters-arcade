import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { pieces } from '../track';
import { WINTERS_CALM_FIXTURES, type Fixture } from './fixtures';
import {
  CHECKPOINT_FIELDS,
  checkpointFieldsFor,
  PAD_CHECKPOINT_FIELDS,
  recordFixture,
} from './record';

const SLICE: Fixture = {
  id: 'unit-sit-in',
  course: 'slice',
  about: 'a short, quiet race for the recorder tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
};

describe('the recorder and launch pads', () => {
  it('leaves a slice recording as it always was: no pad column', () => {
    const golden = recordFixture(SLICE);
    expect(golden.checkpointFields).toEqual(CHECKPOINT_FIELDS);
    expect(golden.checkpointFields).not.toContain('onPad');
    for (const c of golden.checkpoints)
      for (const row of c.riders) expect(row).toHaveLength(CHECKPOINT_FIELDS.length);
  });

  it('adds one column to a full-lap recording: whether each rider is on a pad', () => {
    const golden = recordFixture(WINTERS_CALM_FIXTURES[0] as Fixture);
    // A column per feature, in order: the pads' first, then the primes'.
    expect(golden.checkpointFields).toEqual(
      checkpointFieldsFor({ pads: true, primes: true, wild: true, tactics: true }),
    );
    expect(golden.checkpointFields.slice(0, PAD_CHECKPOINT_FIELDS.length)).toEqual(
      PAD_CHECKPOINT_FIELDS,
    );
    expect(PAD_CHECKPOINT_FIELDS.slice(0, -1)).toEqual(CHECKPOINT_FIELDS);
    const on = PAD_CHECKPOINT_FIELDS.indexOf('onPad');
    const pads = pieces(courseDefinition('winters'), 'pad');
    let onCount = 0;
    for (const c of golden.checkpoints)
      for (const row of c.riders) {
        expect(row).toHaveLength(golden.checkpointFields.length);
        const s = row[0] as number;
        const inside = pads.some((p) => s >= p.from && s <= p.to);
        expect(row[on], `s ${s}`).toBe(inside ? 1 : 0);
        onCount += row[on] as number;
      }
    expect(onCount).toBeGreaterThan(0);
  });
});
