import { describe, expect, it } from 'vitest';
import { WINTERS_CALM_FIXTURES, type Fixture } from './fixtures';
import { checkpointFieldsFor, CHECKPOINT_FIELDS, featuresOf, recordFixture } from './record';
import { courseDefinition } from '../track/courses';

const SLICE: Fixture = {
  id: 'unit-sit-in',
  course: 'slice',
  about: 'a short, quiet race for the recorder tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
};

describe('the recorder and primes', () => {
  it('switches each column on by the piece: the slice has none, the full lap has both', () => {
    expect(featuresOf(courseDefinition('slice'))).toEqual({
      pads: false,
      primes: false,
      wild: false,
      tactics: false,
    });
    expect(featuresOf(courseDefinition('winters'))).toEqual({
      pads: true,
      primes: true,
      wild: true,
      tactics: true,
    });
    expect(
      checkpointFieldsFor({ pads: false, primes: false, wild: false, tactics: false }),
    ).toEqual(CHECKPOINT_FIELDS);
    expect(
      checkpointFieldsFor({ pads: false, primes: true, wild: false, tactics: false }).slice(-1),
    ).toEqual(['primes']);
  });

  it('leaves a slice recording as it always was: no prime column, no prime state', () => {
    const golden = recordFixture(SLICE);
    expect(golden.checkpointFields).not.toContain('primes');
    expect(golden.terminal).not.toHaveProperty('primesWon');
    for (const c of golden.checkpoints)
      for (const row of c.riders) expect(row).toHaveLength(CHECKPOINT_FIELDS.length);
  });

  it('records on the full lap who won each prime: in the terminal and in a column', () => {
    const golden = recordFixture(WINTERS_CALM_FIXTURES[0] as Fixture);
    const won = golden.terminal.primesWon ?? [];
    expect(won.map((w) => w.occurrence)).toEqual([
      'prime-flats#0',
      'prime-surprise#0',
      'prime-valley#0',
    ]);
    const column = golden.checkpointFields.indexOf('primes');
    const last = golden.checkpoints[golden.checkpoints.length - 1]!;
    const total = last.riders.reduce((n, row) => n + (row[column] as number), 0);
    expect(total).toBe(won.length);
    // The events carry the name of the showing, and the bell.
    const types = golden.events.map((e) => e.type);
    expect(types.filter((t) => t === 'prime')).toHaveLength(3);
    expect(types.filter((t) => t === 'primeAhead')).toHaveLength(3);
  });
});
