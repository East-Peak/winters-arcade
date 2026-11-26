import { describe, expect, it } from 'vitest';
import { createDigest } from './digest';

const of = (...batches: number[][]): string => {
  const digest = createDigest();
  for (const batch of batches) digest.add(batch);
  return digest.hex();
};

describe('the running digest', () => {
  it('is the same for the same numbers', () => {
    expect(of([1, 2.5], [3])).toBe(of([1, 2.5], [3]));
  });

  it('sees a one-bit change in a double', () => {
    expect(of([1])).not.toBe(of([1 + Number.EPSILON]));
  });

  it('tells -0 from 0', () => {
    expect(of([0])).not.toBe(of([-0]));
  });

  it('depends on order', () => {
    expect(of([1, 2])).not.toBe(of([2, 1]));
  });

  it('can be read part way without disturbing the rest', () => {
    const digest = createDigest();
    digest.add([1]);
    const early = digest.hex();
    expect(digest.hex()).toBe(early);
    digest.add([2]);
    expect(digest.hex()).toBe(of([1], [2]));
    expect(digest.hex()).not.toBe(early);
  });
});
