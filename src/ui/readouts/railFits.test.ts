import { describe, expect, it } from 'vitest';
import { railFits } from './radar';

describe('railFits: a phone hides the race rail rather than squeeze it', () => {
  it('shows at 100 px tall or more, hides below', () => {
    expect(railFits(100)).toBe(true);
    expect(railFits(560)).toBe(true);
    expect(railFits(99.5)).toBe(false);
    expect(railFits(0)).toBe(false);
  });
});
