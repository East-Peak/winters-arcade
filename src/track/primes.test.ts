import { describe, expect, it } from 'vitest';
import { lapLength, nextAhead, occurrences, validateCourse, type CourseDefinition } from './index';
import { loopCourse } from '../test/loopCourse';

const withPrime = (laps: number): CourseDefinition => {
  const base = loopCourse(laps);
  return { ...base, pieces: [...base.pieces, { kind: 'prime', id: 'prime-a', at: 120 }] };
};

describe('primes as course pieces', () => {
  it('stand on every lap, each showing with its own name', () => {
    const two = withPrime(2);
    const length = lapLength(two);
    expect(occurrences(two, 'prime').map((p) => [p.occurrence, p.lap, p.at])).toEqual([
      ['prime-a#0', 0, 120],
      ['prime-a#1', 1, 120 + length],
    ]);
  });

  it('are met at their line', () => {
    expect(nextAhead(withPrime(1), 'prime', 0)?.occurrence).toBe('prime-a#0');
    expect(nextAhead(withPrime(1), 'prime', 121)).toBeUndefined();
  });

  it('must lie within a lap', () => {
    const base = loopCourse(1);
    const prime = (at: number): CourseDefinition => ({
      ...base,
      pieces: [...base.pieces, { kind: 'prime', id: 'p', at }],
    });
    expect(() => validateCourse(prime(100))).not.toThrow();
    expect(() => validateCourse(prime(401))).toThrow(/within one lap/);
  });
});
