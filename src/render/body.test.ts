import { describe, expect, it } from 'vitest';
import { bodyLanguage } from './body';

const range = (pose: (t: number) => number): number => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let t = 0; t < 2; t += 0.01) {
    lo = Math.min(lo, pose(t));
    hi = Math.max(hi, pose(t));
  }
  return hi - lo;
};

describe('bodyLanguage', () => {
  it('sits still and seated when cruising in the wheels', () => {
    const pose = bodyLanguage('cruising', false, 0.37, 0);
    expect(pose).toEqual({ rock: 0, rise: 0, nod: 0 });
  });

  it('gets out of the saddle and throws the bike around when winding up: the tell', () => {
    expect(bodyLanguage('rivet', true, 0, 0).rise).toBeGreaterThan(0.08);
    expect(range((t) => bodyLanguage('rivet', true, t, 0).rock)).toBeGreaterThan(0.3);
  });

  it('reads more effort at each step: cruising < working < on the rivet < winding up', () => {
    const sway = (effort: 'cruising' | 'working' | 'rivet', windUp: boolean): number =>
      range((t) => bodyLanguage(effort, windUp, t, 0).rock) +
      range((t) => bodyLanguage(effort, windUp, t, 0).nod);
    expect(sway('cruising', false)).toBe(0);
    expect(sway('working', false)).toBeGreaterThan(0);
    expect(sway('rivet', false)).toBeGreaterThan(sway('working', false));
    expect(sway('rivet', true)).toBeGreaterThan(sway('rivet', false));
  });

  it('gives each rider their own rhythm, and is a pure function of time', () => {
    expect(bodyLanguage('rivet', false, 0.4, 0)).toEqual(bodyLanguage('rivet', false, 0.4, 0));
    expect(bodyLanguage('rivet', false, 0.4, 0).nod).not.toBe(
      bodyLanguage('rivet', false, 0.4, 2).nod,
    );
  });
});
