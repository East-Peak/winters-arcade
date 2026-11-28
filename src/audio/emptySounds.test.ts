import { describe, expect, it } from 'vitest';
import { ONE_SHOT_NAMES, oneShot } from './oneshots';

describe('the two sounds for the press at empty (the owner picks by ear)', () => {
  it('are ordinary one-shots', () => {
    expect(ONE_SHOT_NAMES).toContain('quack');
    expect(ONE_SHOT_NAMES).toContain('engine');
  });

  it('the quack is short and nasal: a downward glide, twice over, on its own voice', () => {
    const shot = oneShot('quack', 0);
    expect(shot.duration).toBeLessThan(0.45);
    expect(shot.notes.length).toBeGreaterThanOrEqual(1);
    for (const n of shot.notes) {
      expect(n.voice).toBe('quack');
      expect(n.glideTo).toBeDefined();
      expect(n.glideTo ?? Infinity).toBeLessThan(n.freq);
    }
  });

  it('the engine sputters out of gas: short uneven pops that sag in pitch, then one dies away', () => {
    const shot = oneShot('engine', 0);
    expect(shot.notes.every((n) => n.voice === 'churn')).toBe(true);
    expect(shot.notes.length).toBeGreaterThanOrEqual(7);
    const pops = shot.notes.slice(0, -1);
    const last = shot.notes[shot.notes.length - 1]!;
    // Pops, not pulses: each one short.
    for (const n of pops) expect(n.duration).toBeLessThanOrEqual(0.06);
    // A sputter is uneven: the gaps both shrink and grow (a regular slowing reads as a starter).
    const gaps = shot.notes.slice(1).map((n, i) => n.at - (shot.notes[i]?.at ?? 0));
    const steps = gaps.slice(1).map((g, i) => g - gaps[i]!);
    expect(steps.some((d) => d > 0.02)).toBe(true);
    expect(steps.some((d) => d < -0.02)).toBe(true);
    // The pitch sags from pop to pop, and stays where a small speaker can carry it.
    for (let i = 1; i < shot.notes.length; i++)
      expect(shot.notes[i]!.freq).toBeLessThan(shot.notes[i - 1]!.freq);
    expect(pops[0]!.freq).toBeGreaterThanOrEqual(180);
    expect(last.glideTo ?? Infinity).toBeLessThan(last.freq * 0.5);
    expect(shot.duration).toBeLessThan(1.4);
  });

  it('do not follow the music key (they are effects, like the whistles)', () => {
    expect(oneShot('quack', 5).notes).toEqual(oneShot('quack', 0).notes);
    expect(oneShot('engine', 5).notes).toEqual(oneShot('engine', 0).notes);
  });
});
