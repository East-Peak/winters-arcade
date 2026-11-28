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

  it('the engine will not turn over: starter-motor pulses that slow, then the last one dies away', () => {
    const shot = oneShot('engine', 0);
    expect(shot.notes.every((n) => n.voice === 'churn')).toBe(true);
    expect(shot.notes.length).toBeGreaterThanOrEqual(5);
    const gaps = shot.notes.slice(1).map((n, i) => n.at - (shot.notes[i]?.at ?? 0));
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]!).toBeGreaterThan(gaps[i - 1]!);
    const last = shot.notes[shot.notes.length - 1]!;
    expect(last.glideTo ?? Infinity).toBeLessThan(last.freq * 0.7);
    expect(shot.duration).toBeLessThan(1.4);
  });

  it('do not follow the music key (they are effects, like the whistles)', () => {
    expect(oneShot('quack', 5).notes).toEqual(oneShot('quack', 0).notes);
    expect(oneShot('engine', 5).notes).toEqual(oneShot('engine', 0).notes);
  });
});
