import { describe, expect, it } from 'vitest';
import { bust, isHeld, newPenalty, speedCapFactor, tickPenalty } from './penalty';

describe('penalty', () => {
  it('starts clean', () => {
    expect(newPenalty()).toEqual({
      holdTimeLeft: 0,
      penaltySeconds: 0,
      busts: 0,
      disqualified: false,
    });
    expect(isHeld(newPenalty())).toBe(false);
    expect(speedCapFactor(newPenalty())).toBe(1);
  });
  it('bust holds for 2 s, adds 5 s, counts one bust', () => {
    const p = Object.freeze(newPenalty());
    const b = bust(p);
    expect(b).toEqual({ holdTimeLeft: 2, penaltySeconds: 5, busts: 1, disqualified: false });
    expect(isHeld(b)).toBe(true);
    expect(speedCapFactor(b)).toBe(0.5);
    expect(p.busts).toBe(0);
  });
  it('a bust while held does not stack', () => {
    const b = bust(newPenalty());
    expect(bust(b)).toBe(b);
  });
  it('the hold ends exactly when time runs out and never goes negative', () => {
    let p = bust(newPenalty());
    p = tickPenalty(p, 1.5);
    expect(p.holdTimeLeft).toBeCloseTo(0.5, 12);
    expect(isHeld(p)).toBe(true);
    p = tickPenalty(p, 0.5);
    expect(p.holdTimeLeft).toBe(0);
    expect(isHeld(p)).toBe(false);
    expect(tickPenalty(p, 5).holdTimeLeft).toBe(0);
  });
  it('the 3rd bust disqualifies; the 2nd does not', () => {
    let p = newPenalty();
    for (let i = 1; i <= 3; i++) {
      p = bust(p);
      expect(p.busts).toBe(i);
      expect(p.disqualified).toBe(i === 3);
      p = tickPenalty(p, 2);
    }
    expect(p.penaltySeconds).toBe(15);
  });
  it('integrating speedCapFactor over the hold loses exactly 1 s of full-speed travel', () => {
    let p = bust(newPenalty());
    const dt = 0.25; // exactly representable
    let lost = 0;
    for (let i = 0; i < 16; i++) {
      lost += (1 - speedCapFactor(p)) * dt;
      p = tickPenalty(p, dt);
    }
    expect(lost).toBeCloseTo(1, 12);
  });
  it('at dt = 1/60 the hold ends after exactly 120 ticks', () => {
    let p = bust(newPenalty());
    for (let i = 1; i <= 120; i++) {
      p = tickPenalty(p, 1 / 60);
      expect(isHeld(p)).toBe(i < 120);
    }
    expect(p.holdTimeLeft).toBe(0);
  });
  it('ignores non-finite or non-positive dt', () => {
    const p = bust(newPenalty());
    for (const dt of [0, -1, NaN, Infinity]) expect(tickPenalty(p, dt)).toBe(p);
  });
});
