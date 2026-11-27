import { describe, expect, it } from 'vitest';
import { divergences, unexpectedEnds } from './compare';
import type { Fixture } from './fixtures';
import { recordFixture, type Golden } from './record';

const SMALL: Fixture = {
  id: 'unit-sit-in',
  course: 'slice',
  about: 'a short, quiet race for the comparison tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
};

const golden = recordFixture(SMALL);
// What a stored golden is: the recording after a trip through JSON.
const stored = (): Golden => JSON.parse(JSON.stringify(golden)) as Golden;
type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const edit = (change: (g: Mutable<Golden>) => void): Golden => {
  const copy = stored() as Mutable<Golden>;
  change(copy);
  return copy;
};

describe('comparing a recording with a stored golden', () => {
  it('finds nothing when they match, whatever JSON did to -0 and NaN', () => {
    expect(divergences(stored(), golden)).toEqual([]);
  });

  it('names the checkpoint, step, rider and field of the first difference', () => {
    const changed = edit((g) => {
      const row = (g.checkpoints[3] as Mutable<Golden>['checkpoints'][number]).riders[2] as (
        number | null
      )[];
      row[2] = (row[2] as number) + 1e-12;
    });
    const [message, ...rest] = divergences(stored(), changed);
    expect(rest).toEqual([]);
    expect(message).toContain(SMALL.id);
    expect(message).toContain('checkpoint 3 (step 240)');
    expect(message).toContain('rider 2 (feather)');
    expect(message).toContain('field v');
  });

  it('reports an event that moved, with both versions', () => {
    const changed = edit((g) => {
      const e = g.events[1] as { step: number };
      e.step += 1;
    });
    const [message] = divergences(stored(), changed);
    expect(message).toContain('event 1');
    expect(message).toContain(`"step":${(golden.events[1]?.step ?? 0) + 1}`);
  });

  it('reports a lost event as a difference in the count', () => {
    const changed = edit((g) => g.events.pop());
    expect(divergences(stored(), changed).join('\n')).toContain(
      `${golden.events.length} events expected, ${golden.events.length - 1} got`,
    );
  });

  it('reports a change that only the digest sees', () => {
    const changed = edit((g) => {
      (g.checkpoints[0] as { digest: string }).digest = '0'.repeat(64);
    });
    expect(divergences(stored(), changed)[0]).toContain('digest');
  });

  it('reports the terminal snapshot, the results and the projections', () => {
    const changed = edit((g) => {
      (g.terminal.riders[1] as { v: number }).v += 1;
      (g.results[0] as { place: number }).place = 9;
      g.projected = ['limpet'];
    });
    const text = divergences(stored(), changed).join('\n');
    expect(text).toContain('terminal');
    expect(text).toContain('results');
    expect(text).toContain('projected');
  });
});

describe('a golden that did not simply finish', () => {
  const clean = (): Golden => stored();
  const withProjection = (): Golden => ({ ...stored(), projected: ['limpet'] });
  const timedOut = (): Golden => ({ ...stored(), timedOut: true });

  it('is fine when every finish was ridden', () => {
    expect(unexpectedEnds(SMALL, clean())).toEqual([]);
  });

  it('fails on a projected finish, and on a timeout', () => {
    expect(unexpectedEnds(SMALL, withProjection())[0]).toContain('projected');
    expect(unexpectedEnds(SMALL, withProjection())[0]).toContain('limpet');
    expect(unexpectedEnds(SMALL, timedOut())[0]).toContain('timed out');
  });

  it('allows what the fixture declares, with its reason, and no more', () => {
    const allowing: Fixture = {
      ...SMALL,
      allows: { projected: ['limpet'], timedOut: true, reason: 'the cap is the point' },
    };
    expect(unexpectedEnds(allowing, withProjection())).toEqual([]);
    expect(unexpectedEnds(allowing, timedOut())).toEqual([]);
    const other = { ...stored(), projected: ['rookie'] };
    expect(unexpectedEnds(allowing, other)[0]).toContain('rookie');
  });
});
