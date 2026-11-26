import { describe, expect, it } from 'vitest';
import { createEmptyBoostNag, EMPTY_NAG_SECONDS } from './emptyBoost';

const press = { pressed: true, matches: 0, burning: false, held: false, racing: true };

describe('Space with no boosts left', () => {
  it('says so', () => {
    expect(createEmptyBoostNag().step(press, 10)).toBe(true);
  });

  it('says nothing unless Space was pressed', () => {
    expect(createEmptyBoostNag().step({ ...press, pressed: false }, 10)).toBe(false);
  });

  it('says nothing while there is a boost to burn', () => {
    expect(createEmptyBoostNag().step({ ...press, matches: 1 }, 10)).toBe(false);
  });

  it('says nothing while a boost is burning: the press stacks nothing and the bike is flying', () => {
    expect(createEmptyBoostNag().step({ ...press, burning: true }, 10)).toBe(false);
  });

  it('says nothing when the ref has you (the button argues) or once the race is over', () => {
    expect(createEmptyBoostNag().step({ ...press, held: true }, 10)).toBe(false);
    expect(createEmptyBoostNag().step({ ...press, racing: false }, 10)).toBe(false);
  });

  it('does not nag: once per spell of presses, then again after a few seconds', () => {
    const nag = createEmptyBoostNag();
    expect(nag.step(press, 10)).toBe(true);
    expect(nag.step(press, 10.2)).toBe(false);
    expect(nag.step(press, 10 + EMPTY_NAG_SECONDS - 0.1)).toBe(false);
    expect(nag.step(press, 10 + EMPTY_NAG_SECONDS)).toBe(true);
  });

  it('a press that was refused for another reason does not use up the allowance', () => {
    const nag = createEmptyBoostNag();
    expect(nag.step({ ...press, held: true }, 10)).toBe(false);
    expect(nag.step(press, 10.1)).toBe(true);
  });

  it('forgets on reset (a new race)', () => {
    const nag = createEmptyBoostNag();
    nag.step(press, 10);
    nag.reset();
    expect(nag.step(press, 0)).toBe(true);
  });
});
