import { describe, expect, it } from 'vitest';
import { applyOverrides, parseOverride } from './overrides';

const roots = () => ({
  GAME: { chase: { bonus: 0.45 }, pickups: { at: [{ s: 1, d: 2 }] } },
  TUNING: { draft: { maxReduction: 0.3 } },
  ROSTER: [
    { id: 'you', strength: 1, attacksAt: [] as number[] },
    { id: 'diesel', strength: 1.08, attacksAt: [1850] },
  ],
});

describe('parseOverride', () => {
  it('splits path and numeric value', () => {
    expect(parseOverride('GAME.chase.bonus=0.6')).toEqual({
      path: ['GAME', 'chase', 'bonus'],
      value: 0.6,
    });
  });

  it('reads comma lists as number arrays', () => {
    expect(parseOverride('ROSTER.feather.attacksAt=640,1010,1855').value).toEqual([
      640, 1010, 1855,
    ]);
  });

  it('fails loudly on malformed input', () => {
    expect(() => parseOverride('nonsense')).toThrow(/path=value/);
    expect(() => parseOverride('GAME.chase.bonus=abc')).toThrow(/number/);
  });
});

describe('applyOverrides', () => {
  it('changes a nested number in place', () => {
    const r = roots();
    applyOverrides(['GAME.chase.bonus=0.6', 'TUNING.draft.maxReduction=0.35'], r);
    expect(r.GAME.chase.bonus).toBe(0.6);
    expect(r.TUNING.draft.maxReduction).toBe(0.35);
  });

  it('finds roster riders by id and replaces attack lists', () => {
    const r = roots();
    applyOverrides(['ROSTER.diesel.strength=1.05', 'ROSTER.diesel.attacksAt=640,1010'], r);
    expect(r.ROSTER[1]).toMatchObject({ strength: 1.05, attacksAt: [640, 1010] });
  });

  it('indexes into arrays by number', () => {
    const r = roots();
    applyOverrides(['GAME.pickups.at.0.s=99'], r);
    expect((r.GAME.pickups.at as { s: number }[])[0]!.s).toBe(99);
  });

  it('refuses unknown roots, unknown keys, non-leaves and type changes', () => {
    expect(() => applyOverrides(['NOPE.a=1'], roots())).toThrow(/unknown/i);
    expect(() => applyOverrides(['GAME.chase.bogus=1'], roots())).toThrow(/unknown/i);
    expect(() => applyOverrides(['ROSTER.nobody.strength=1'], roots())).toThrow(/unknown/i);
    expect(() => applyOverrides(['GAME.chase=1'], roots())).toThrow(/number/i);
    expect(() => applyOverrides(['ROSTER.diesel.attacksAt=5'], roots())).toThrow(/list/i);
  });

  it('returns what it applied for the header', () => {
    expect(applyOverrides(['GAME.chase.bonus=0.6'], roots())).toEqual(['GAME.chase.bonus=0.6']);
  });
});
