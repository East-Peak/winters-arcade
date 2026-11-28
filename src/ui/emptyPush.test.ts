import { describe, expect, it } from 'vitest';
import { createEmptyPush, EMPTY_PUSH_SECONDS, parseEmptySound } from './emptyPush';

const press = { pressed: true, canPush: false, held: false, racing: true };

describe('the press at empty', () => {
  it('fires on a fresh press when Legs cannot push', () => {
    const gate = createEmptyPush();
    expect(gate.step(press, 10)).toBe(true);
  });

  it('does not fire without a fresh press: holding push through the moment Legs run out is the snap, not this', () => {
    const gate = createEmptyPush();
    expect(gate.step({ ...press, pressed: false }, 10)).toBe(false);
  });

  it('does not fire while Legs can push', () => {
    const gate = createEmptyPush();
    expect(gate.step({ ...press, canPush: true }, 10)).toBe(false);
  });

  it('does not fire while the ref has the rider, or off the race', () => {
    const gate = createEmptyPush();
    expect(gate.step({ ...press, held: true }, 10)).toBe(false);
    expect(gate.step({ ...press, racing: false }, 10)).toBe(false);
  });

  it('is at most once a second', () => {
    const gate = createEmptyPush();
    expect(gate.step(press, 10)).toBe(true);
    expect(gate.step(press, 10 + EMPTY_PUSH_SECONDS * 0.9)).toBe(false);
    expect(gate.step(press, 10 + EMPTY_PUSH_SECONDS)).toBe(true);
  });

  it('a refused press does not use up the second', () => {
    const gate = createEmptyPush();
    expect(gate.step({ ...press, held: true }, 10)).toBe(false);
    expect(gate.step(press, 10.1)).toBe(true);
  });

  it('starts over with a new race', () => {
    const gate = createEmptyPush();
    gate.step(press, 10);
    gate.reset();
    expect(gate.step(press, 0.5)).toBe(true);
  });
});

describe('which sound the empty press makes', () => {
  it('uses the default unless ?empty= names one, in any build', () => {
    expect(parseEmptySound(new URLSearchParams(''), 'engine')).toBe('engine');
    expect(parseEmptySound(new URLSearchParams('empty=quack'), 'engine')).toBe('quack');
    expect(parseEmptySound(new URLSearchParams('empty=engine'), 'quack')).toBe('engine');
    expect(parseEmptySound(new URLSearchParams('empty=banana'), 'engine')).toBe('engine');
  });
});
