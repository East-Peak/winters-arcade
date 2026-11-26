import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { ARGUMENTS, COPY, POPUPS, REF_YELLS, penaltyWords } from './copy';

describe('penaltyWords: the penalty, worded', () => {
  it('says one second as a second, and whole numbers in words', () => {
    expect(penaltyWords(1)).toEqual({
      amount: 'a second',
      count: 'one second',
      number: 'one',
      plus: '+1 second',
    });
    expect(penaltyWords(5)).toMatchObject({ amount: 'five seconds', plus: '+5 seconds' });
  });
  it('falls back to digits for anything else', () => {
    expect(penaltyWords(1.5)).toMatchObject({ amount: '1.5 seconds', plus: '+1.5 seconds' });
    expect(penaltyWords(12)).toMatchObject({ amount: '12 seconds' });
  });
});

describe('the ref speaks the shipped penalty', () => {
  const w = penaltyWords(TUNING.penalty.penaltySeconds);
  const everything = [
    ...REF_YELLS,
    ...ARGUMENTS.map((a) => a.ref),
    POPUPS.released,
    ...COPY.howTo.map((h) => h[1]),
    ...COPY.howToTouch.map((h) => h[1]),
  ].join('\n');

  it('names the penalty from TUNING', () => {
    expect(REF_YELLS[0]).toContain(w.amount);
    expect(POPUPS.released).toContain(w.plus);
  });
  it('never states a number of seconds that is not the penalty', () => {
    const spelled = ['five seconds', 'Five seconds', '+5 seconds', 'Five more'];
    if ((TUNING.penalty.penaltySeconds as number) !== 5) {
      for (const s of spelled) expect(everything).not.toContain(s);
    }
  });
});
