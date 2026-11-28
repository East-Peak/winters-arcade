import { describe, expect, it } from 'vitest';
import { bodyDisabled } from './bodyController';

describe('?nobody removes the whole body path, for the cost check only', () => {
  it('is on with ?probe and ?nobody', () => {
    expect(bodyDisabled(new URLSearchParams('probe&nobody=1'), true)).toBe(true);
  });

  it('does nothing without ?probe: a shared link can never switch the body off', () => {
    expect(bodyDisabled(new URLSearchParams('nobody=1'), false)).toBe(false);
  });

  it('is off by default', () => {
    expect(bodyDisabled(new URLSearchParams('probe&play'), true)).toBe(false);
  });
});
