import { describe, expect, it } from 'vitest';
import { GAME } from '../../game/config';
import { loadTrack } from '../../track';
import {
  courseMarks,
  headline,
  PAD_CALL_M,
  onPad,
  padAhead,
  primeCall,
  primeCallText,
  type StripMark,
} from './marks';

const winters = loadTrack('winters').course;
const slice = loadTrack('slice').course;

const pad: StripMark = { kind: 'pad', id: 'pad-a#0', from: 500, to: 600 };
const prime: StripMark = { kind: 'prime', id: 'prime-a#0', at: 1200 };
const bell = 1200 - GAME.prime.announce;
const nobody = { s: 0, lead: 0, won: [] as string[] };

describe('courseMarks', () => {
  it('lists every pad and every set prime of a course, by where the road has them', () => {
    const marks = courseMarks(winters);
    expect(marks.filter((m) => m.kind === 'pad')).toHaveLength(3);
    expect(marks.filter((m) => m.kind === 'prime')).toHaveLength(2);
    expect(marks).toContainEqual({ kind: 'pad', id: 'pad-flats#0', from: 450, to: 550 });
    expect(marks).toContainEqual({ kind: 'prime', id: 'prime-flats#0', at: 1200 });
  });

  it('is empty on a course with neither', () => {
    expect(courseMarks(slice)).toEqual([]);
  });
});

describe('the prime call', () => {
  it('is silent until the leading rider reaches the bell', () => {
    expect(primeCall([prime], { ...nobody, s: 800, lead: bell - 1 })).toBeNull();
  });

  it('says how far the line is for the player, from the bell on', () => {
    expect(primeCall([prime], { ...nobody, s: 900, lead: bell })).toEqual({
      id: prime.id,
      metres: 300,
    });
    expect(primeCall([prime], { ...nobody, s: 860, lead: bell + 10 })?.metres).toBe(340);
  });

  it('clears at the line and when the prime is won', () => {
    expect(primeCall([prime], { ...nobody, s: 1200, lead: 1250 })).toBeNull();
    expect(primeCall([prime], { s: 1000, lead: 1250, won: [prime.id] })).toBeNull();
  });

  it('is not made for a prime that is not in the list', () => {
    expect(primeCall([pad], { ...nobody, s: 900, lead: 1000 })).toBeNull();
    expect(primeCall([], { ...nobody, s: 900, lead: 1000 })).toBeNull();
  });

  it('calls the nearest prime that is still open', () => {
    const second: StripMark = { kind: 'prime', id: 'prime-b#0', at: 1300 };
    const call = primeCall([second, prime], { s: 1000, lead: 1100, won: [] });
    expect(call?.id).toBe(prime.id);
    expect(primeCall([second, prime], { s: 1000, lead: 1100, won: [prime.id] })?.id).toBe(
      second.id,
    );
  });

  it('reads to the nearest 10 m', () => {
    expect(primeCallText(300)).toBe('PRIME IN 300 m');
    expect(primeCallText(324)).toBe('PRIME IN 320 m');
    expect(primeCallText(386)).toBe('PRIME IN 390 m');
    expect(primeCallText(-4)).toBe('PRIME IN 0 m');
  });
});

describe('pad ahead', () => {
  it('is the distance to the next pad, within the call distance', () => {
    expect(padAhead([pad], 500 - PAD_CALL_M)).toBe(PAD_CALL_M);
    expect(padAhead([pad], 500 - PAD_CALL_M - 1)).toBeNull();
  });

  it('is nothing on a pad and past it', () => {
    expect(padAhead([pad], 520)).toBeNull();
    expect(padAhead([pad], 700)).toBeNull();
  });

  it('ignores primes', () => {
    expect(padAhead([prime], 1150)).toBeNull();
  });

  it('knows when the rider is on a pad', () => {
    expect(onPad([pad], 499)).toBe(false);
    expect(onPad([pad], 520)).toBe(true);
    expect(onPad([pad], 700)).toBe(false);
    expect(onPad([prime], 1200)).toBe(false);
  });
});

describe('headline: the strip word for what is coming', () => {
  it('is the next landmark when nothing is called', () => {
    expect(headline({ call: null, padIn: null, boosts: 2 })).toEqual({
      kind: 'dist',
    });
  });

  it('a prime call takes the word, ahead of a pad', () => {
    expect(headline({ call: { id: 'p', metres: 300 }, padIn: 80, boosts: 2 })).toEqual({
      kind: 'prime',
      label: 'PRIME IN',
      value: '300 m',
    });
  });

  it('a pad is announced to a rider who carries a boost, and only to that rider', () => {
    expect(headline({ call: null, padIn: 84, boosts: 1 })).toEqual({
      kind: 'pad',
      label: 'MATCH ZONE IN',
      value: '80 m',
    });
    expect(headline({ call: null, padIn: 84, boosts: 0 })).toEqual({ kind: 'dist' });
  });

  it('on the pad, the rider with a boost is told to light it and what it is worth', () => {
    expect(headline({ call: null, padIn: null, onPad: true, boosts: 1 })).toEqual({
      kind: 'pad',
      label: 'BURN A MATCH',
      value: 'LASTS 1.5x',
    });
    expect(headline({ call: null, padIn: null, onPad: true, boosts: 0 })).toEqual({ kind: 'dist' });
  });
});
