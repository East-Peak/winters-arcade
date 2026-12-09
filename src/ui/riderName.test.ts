import { describe, expect, it } from 'vitest';
import { fieldPlan, MAX_FIELD } from '../game/field';
import { riderName } from './riderName';

describe('display names', () => {
  it('renames exactly one rider across the full field, preserving all recorded names', () => {
    const field = fieldPlan(MAX_FIELD);
    const before = JSON.stringify(field);
    expect(field.filter((r) => riderName(r) !== r.name).map((r) => r.id)).toEqual(['limpet']);
    expect(riderName(field.find((r) => r.id === 'limpet')!)).toBe('Wheelsucker');
    expect(JSON.stringify(field)).toBe(before);
  });

  it('keys aliases by identity, not matching text', () => {
    expect(riderName({ id: 'other', name: 'The Limpet' })).toBe('The Limpet');
    expect(riderName({ id: 'limpet', name: 'legacy' })).toBe('Wheelsucker');
  });
});
