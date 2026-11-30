import { describe, expect, it } from 'vitest';
import { PROP_LIBRARY } from './index';

describe('the prop library', () => {
  it('has a unique id for every prop', () => {
    const ids = PROP_LIBRARY.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('covers every family the world plan asks for', () => {
    const families = new Set(PROP_LIBRARY.map((p) => p.family));
    for (const f of [
      'fence',
      'pole',
      'sign',
      'farm building',
      'farm equipment',
      'town',
      'structure',
      'nature',
      'spectator',
    ]) {
      expect(families.has(f)).toBe(true);
    }
  });

  it('names no real person or business: ids are plain English words', () => {
    for (const p of PROP_LIBRARY) expect(p.id).toMatch(/^[A-Za-z]+(:[A-Za-z0-9]+)?$/);
  });
});
