import { describe, expect, it } from 'vitest';
import { parseLod } from './look';

const lod = (query: string, allowed = true) => parseLod(new URLSearchParams(query), allowed);

describe('?lod=', () => {
  it('is left to the distance unless asked', () => {
    expect(lod('')).toBe('auto');
    expect(lod('lod=sometimes')).toBe('auto');
  });
  it('draws every rider near, or every rider far, to compare the two models', () => {
    expect(lod('lod=near')).toBe('near');
    expect(lod('lod=far')).toBe('far');
  });
  it('is a dev aid only', () => {
    expect(lod('lod=far', false)).toBe('auto');
  });
});
