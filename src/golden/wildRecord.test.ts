import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { MUSETTES } from '../track/wild';
import { WINTERS_FIXTURES, type Fixture } from './fixtures';
import { recordFixture } from './record';

const SLICE: Fixture = {
  id: 'unit-sit-in',
  course: 'slice',
  about: 'a short, quiet race for the recorder tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
};

describe('the recorder and the wild cards', () => {
  it('leaves a slice recording as it always was: no wild state', () => {
    const golden = recordFixture(SLICE);
    expect(golden.terminal).not.toHaveProperty('wild');
  });

  it('records on the full lap what was drawn, and who won the surprise prime', () => {
    const fixture = WINTERS_FIXTURES[0] as Fixture;
    const golden = recordFixture(fixture);
    const wild = golden.terminal.wild;
    expect(wild?.surprise).toBe(fixture.wild?.surprise);
    expect(wild?.musette).toBe(fixture.wild?.musette);
    const won = golden.terminal.primesWon?.find((w) => w.occurrence === 'prime-surprise#0');
    expect(wild?.surpriseWinner).toBe(won?.rider ?? null);
    expect(golden.terminal.primesWon?.map((w) => w.occurrence)).toContain('prime-surprise#0');
  });

  it('names the bag in each hand-up event on the full lap, and never on the slice', () => {
    const fixture = WINTERS_FIXTURES[1] as Fixture;
    const grabs = recordFixture(fixture).events.filter((e) => e.type === 'grab');
    expect(grabs.length).toBeGreaterThan(0);
    for (const g of grabs) expect(g.bag).toBe(fixture.wild?.musette);
    const slice = recordFixture(SLICE).events.filter((e) => e.type === 'grab');
    for (const g of slice) expect(g).not.toHaveProperty('bag');
  });

  it('digests the draw: the same race with another musette digests differently', () => {
    const fixture = WINTERS_FIXTURES[0] as Fixture;
    const other = MUSETTES.find((m) => m !== fixture.wild?.musette) as (typeof MUSETTES)[number];
    const a = recordFixture(fixture);
    const b = recordFixture({ ...fixture, wild: { ...fixture.wild!, musette: other } });
    expect(b.finalDigest).not.toBe(a.finalDigest);
  });
});

describe('the full lap goldens pin the wild cards by name', () => {
  const data = courseDefinition('winters').wild!;

  it('every fixture names its surprise prime inside a listed stretch', () => {
    for (const f of WINTERS_FIXTURES) {
      const at = f.wild?.surprise;
      expect(at, f.id).toBeTypeOf('number');
      expect(
        data.surprise.some((s) => (at as number) >= s.from && (at as number) <= s.to),
        f.id,
      ).toBe(true);
    }
  });

  it('cover every musette outcome and at least two different surprise places', () => {
    expect(new Set(WINTERS_FIXTURES.map((f) => f.wild?.musette))).toEqual(new Set(MUSETTES));
    expect(new Set(WINTERS_FIXTURES.map((f) => f.wild?.surprise)).size).toBeGreaterThanOrEqual(2);
  });
});
