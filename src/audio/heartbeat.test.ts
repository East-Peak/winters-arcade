import { describe, expect, it } from 'vitest';
import { heartPair } from './heartbeat';

describe('one heartbeat: a soft double thump', () => {
  it('is a lub then a dub, the dub softer and lower', () => {
    const [lub, dub] = heartPair(1, 0.6);
    expect(lub?.at).toBe(0);
    expect(dub?.at).toBeGreaterThan(0.05);
    expect(dub?.gain).toBeLessThan(lub?.gain ?? 0);
    expect(dub?.freq).toBeLessThan(lub?.freq ?? 0);
  });

  it('finishes inside its own period, even at the quickest rate', () => {
    for (const period of [0.353, 0.45, 0.6, 1]) {
      const notes = heartPair(1, period);
      expect(notes).toHaveLength(2);
      for (const n of notes) expect(n.at + n.duration).toBeLessThanOrEqual(period);
    }
  });

  it('scales with the loudness asked for and is silent at none', () => {
    const loud = heartPair(1, 0.6)[0]?.gain ?? 0;
    const soft = heartPair(0.25, 0.6)[0]?.gain ?? 0;
    expect(soft).toBeCloseTo(loud * 0.25, 6);
    expect(heartPair(0, 0.6)).toEqual([]);
  });

  it('is not a one-shot: it has no name the music ducks for', () => {
    expect(heartPair(1, 0.5).every((n) => n.duration > 0)).toBe(true);
  });
});
