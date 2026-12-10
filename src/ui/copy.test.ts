import { describe, expect, it, vi } from 'vitest';
import { TUNING } from '../sim';
import * as copy from './copy';
import { POPUPS, bottlePopup, komPopup, penaltyWords } from './copy';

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

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Every line of copy that states the penalty, with the worded form of the number it must carry. */
function penaltyLines(
  copy: typeof import('./copy'),
  w: ReturnType<typeof penaltyWords>,
): [string, string][] {
  const { ARGUMENTS, POPUPS, REF_YELLS } = copy;
  return [
    [REF_YELLS[0] as string, w.amount],
    [REF_YELLS[1] as string, `${capital(w.number)} more`],
    [ARGUMENTS[0]?.ref as string, capital(w.count)],
    [ARGUMENTS[1]?.ref as string, w.amount],
    [POPUPS.released, w.plus],
  ];
}

/** The seconds-phrases a piece of copy uses ("five seconds", "+1 second", "a second"). */
const SECONDS =
  /\+?\d+(?:\.\d+)? seconds?|\b(?:no|one|two|three|four|five|six|seven|eight|nine|ten) seconds?\b|\ba second\b/gi;

describe('the ref speaks the shipped penalty', () => {
  const w = penaltyWords(TUNING.penalty.penaltySeconds);

  it('every line that states the penalty carries the worded number from TUNING', () => {
    const lines = penaltyLines(copy, w);
    expect(lines.length).toBeGreaterThanOrEqual(5);
    for (const [line, wording] of lines) expect(line, line).toContain(wording);
  });

  it('states no number of seconds that is not the penalty, anywhere in the ref’s copy', () => {
    const allowed = new Set([w.amount, w.count, w.plus].map((x) => x.toLowerCase()));
    const everything = [
      ...copy.REF_YELLS,
      ...copy.ARGUMENTS.map((a) => a.ref),
      copy.POPUPS.released,
    ].join('\n');
    const found = (everything.match(SECONDS) ?? []).map((x) => x.toLowerCase());
    expect(found.length).toBeGreaterThan(0);
    for (const phrase of found) expect(allowed, phrase).toContain(phrase);
  });

  // The copy reads TUNING when it loads, so prove the wording follows by loading it again with
  // another penalty injected: nothing in it may still say what the shipped number says.
  for (const seconds of [3, 1.5, 10]) {
    it(`follows the tuning: with a ${seconds} s penalty every penalty line says so`, async () => {
      vi.resetModules();
      const { TUNING: fresh } = await import('../sim');
      const penalty = fresh.penalty as { penaltySeconds: number };
      const shipped = penalty.penaltySeconds;
      penalty.penaltySeconds = seconds;
      try {
        const reloaded = await import('./copy');
        const words = reloaded.penaltyWords(seconds);
        for (const [line, wording] of penaltyLines(reloaded, words)) {
          expect(line, line).toContain(wording);
        }
        const shippedWords = penaltyWords(shipped);
        for (const [line] of penaltyLines(reloaded, words)) {
          expect(line, line).not.toContain(shippedWords.plus);
        }
      } finally {
        penalty.penaltySeconds = shipped;
        vi.resetModules();
      }
    });
  }
});

describe('the reward pop-ups say what the rider really got', () => {
  it('promises a boost only when one came with the bottle or the KOM', () => {
    expect(bottlePopup(true)).toBe(POPUPS.grab);
    expect(bottlePopup(false)).toBe(POPUPS.grabFull);
    expect(komPopup(true)).toBe(POPUPS.kom);
    expect(komPopup(false)).toBe(POPUPS.komFull);
    expect(bottlePopup(false)).not.toContain('match');
    expect(komPopup(false)).not.toContain('match');
  });
});

describe('owner-approved match copy', () => {
  it('names the attack zone in the strip and accessible lesson', () => {
    expect(copy.STRIP.padAhead).toBe('ATTACK ZONE');
    expect(copy.STRIP.padTag).toBe('ATTACK ZONE');
    expect(copy.COPY.howToCard.diagrams.pad).toBe('Attack zone; longer burn');
    for (const course of ['winters', 'berkeley', 'pescadero'] as const) {
      expect(copy.boostText(course, false)).toContain('orange attack zone');
    }
  });
  it('names each burn and preserves its pad suffix and action hint', () => {
    ['Burning a match', 'Burning two matches', 'Burning three matches'].forEach((text, i) => {
      expect(copy.boostPopup(i + 1, false)).toBe(text);
      expect(copy.boostPopup(i + 1, true)).toBe(`${text} · lasts 1.5x`);
    });
    expect(copy.COPY.howToCard.boost).toBe('Burn a match');
  });
  it('retains rewards and omits chaser restrictions from help', () => {
    for (const text of [POPUPS.grab, POPUPS.kom, POPUPS.prime, POPUPS.pickup]) {
      expect(text).toContain('+1 match');
    }
    expect(JSON.stringify(copy.COPY.howToCard)).not.toMatch(/chasers|reserved/i);
    for (const course of ['slice', 'winters', 'berkeley', 'pescadero'] as const) {
      for (const touch of [false, true]) {
        expect(copy.boostText(course, touch)).not.toMatch(/chasers|reserved/i);
      }
    }
  });
});

it('uses the owner’s center-line wording for warnings, teaching and referee calls', () => {
  expect(POPUPS.yellowLine).toBe("Don't cross the center line");
  expect(POPUPS.closeCall).toBe('Over the center line · close call');
  expect(copy.COPY.howToCard.yellowLine).toBe('Center line');
  expect(copy.REF_YELLS[0]).toBe(
    `CENTER LINE! That’s ${penaltyWords(TUNING.penalty.penaltySeconds).amount}, hotshot.`,
  );
});
