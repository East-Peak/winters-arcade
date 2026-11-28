import { describe, expect, it } from 'vitest';
import {
  FEEL,
  glowTarget,
  effortTunnel,
  heartBpm,
  heartLoudness,
  newBody,
  steadyTunnel,
  stepBody,
  swellEnvelope,
  tempoScale,
  type BodyInput,
  type BodyState,
} from './bodyFeel';

const FLOOR = 0.03;
const calm: BodyInput = {
  legs: 1,
  floor: FLOOR,
  burning: false,
  stack: 0,
  pad: false,
  held: false,
};
const DT = 1 / 60;

/** Run `seconds` of frames at fixed input, returning the last state and how many frames snapped. */
function run(state: BodyState, input: BodyInput, seconds: number) {
  let s = state;
  let snaps = 0;
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    const next = stepBody(s, input, DT);
    s = next.state;
    if (next.snapped) snaps += 1;
  }
  return { state: s, snaps };
}

describe('the steady tunnel', () => {
  it('is zero at and above the onset', () => {
    expect(steadyTunnel(1)).toBe(0);
    expect(steadyTunnel(FEEL.tunnelOnset)).toBe(0);
  });
  it('only grows as Legs fall, and never passes its cap', () => {
    let last = 0;
    for (let legs = 1; legs >= 0; legs -= 0.005) {
      const t = steadyTunnel(legs);
      expect(t).toBeGreaterThanOrEqual(last - 1e-12);
      expect(t).toBeLessThanOrEqual(FEEL.tunnelMax);
      last = t;
    }
    expect(steadyTunnel(0)).toBeCloseTo(FEEL.tunnelMax, 6);
  });
  it('is faint at the onset end and strong only under 15%', () => {
    expect(steadyTunnel(0.25)).toBeLessThan(FEEL.tunnelFaint + 1e-9);
    expect(steadyTunnel(0.15)).toBeCloseTo(FEEL.tunnelFaint, 6);
    expect(steadyTunnel(0.05)).toBeGreaterThan(steadyTunnel(0.15) * 2);
  });
  it('tops out below the snap cap so the snap has somewhere to go', () => {
    expect(FEEL.tunnelMax).toBeLessThan(FEEL.snapCap);
  });
});

describe('the episode at empty', () => {
  const nearEmpty: BodyInput = { ...calm, legs: 0.2 };
  const empty: BodyInput = { ...calm, legs: 0 };

  it('snaps once on reaching empty and takes the tunnel past its steady cap', () => {
    const settled = run(newBody(), nearEmpty, 3).state;
    const hit = stepBody(settled, empty, DT);
    expect(hit.snapped).toBe(true);
    const after = run(hit.state, empty, 0.1).state;
    const shown = stepBody(after, empty, DT).state.tunnel;
    expect(shown).toBeGreaterThan(FEEL.tunnelMax);
    expect(shown).toBeLessThanOrEqual(FEEL.snapCap + 1e-9);
  });
  it('eases back to the level Legs give', () => {
    const hit = stepBody(run(newBody(), nearEmpty, 3).state, empty, DT).state;
    const later = run(hit, empty, FEEL.snapSeconds + 2).state;
    expect(later.tunnel).toBeCloseTo(FEEL.tunnelMax, 2);
    expect(later.blown).toBe(0);
  });
  it('does not snap again while Legs flicker around the floor (measured: 59 crossings in 10 s)', () => {
    let s = run(newBody(), nearEmpty, 3).state;
    let snaps = 0;
    for (let i = 0; i < 600; i++) {
      // Push drains to the floor, the floor stops the push, Legs creep over it again.
      const legs = Math.floor(i / 5) % 2 === 0 ? 0.02 : 0.045;
      const r = stepBody(s, { ...calm, legs }, DT);
      s = r.state;
      if (r.snapped) snaps += 1;
    }
    expect(snaps).toBe(1);
  });
  it('re-arms only after Legs stay above 8% for a full second', () => {
    const s0 = stepBody(run(newBody(), nearEmpty, 3).state, empty, DT).state;
    const early = run(s0, { ...calm, legs: 0.09 }, 0.9).state;
    expect(stepBody(early, empty, DT).snapped).toBe(false);
    const late = run(s0, { ...calm, legs: 0.09 }, 1.05).state;
    expect(stepBody(late, empty, DT).snapped).toBe(true);
  });
  it('a dip under 8% restarts the second', () => {
    let s = stepBody(run(newBody(), nearEmpty, 3).state, empty, DT).state;
    s = run(s, { ...calm, legs: 0.09 }, 0.8).state;
    s = run(s, { ...calm, legs: 0.05 }, DT * 2).state;
    s = run(s, { ...calm, legs: 0.09 }, 0.8).state;
    expect(stepBody(s, empty, DT).snapped).toBe(false);
  });
});

describe('a refill opens the view', () => {
  it('a bottle (+35 points) ends a snap in progress and opens the view faster than a creep', () => {
    const hit = stepBody(run(newBody(), { ...calm, legs: 0.2 }, 3).state, { ...calm, legs: 0 }, DT);
    const midSnap = run(hit.state, { ...calm, legs: 0 }, 0.2).state;
    expect(midSnap.blown).toBeGreaterThan(0);
    const bottled = stepBody(midSnap, { ...calm, legs: 0.35 }, DT).state;
    expect(bottled.blown).toBe(0);
    const bottle = run(bottled, { ...calm, legs: 0.35 }, 0.6).state.tunnel;
    expect(bottle).toBeLessThan(steadyTunnel(0.35) + 0.05);
  });
  it('a full-Legs musette clears the tunnel, eased: not at once, and within a few release times', () => {
    const deep = run(newBody(), { ...calm, legs: 0.02 }, 6).state;
    const first = stepBody(deep, calm, DT).state;
    expect(first.tunnel).toBeGreaterThan(0.1);
    expect(run(first, calm, FEEL.releaseSeconds * 3).state.tunnel).toBeLessThan(0.03);
  });
});

describe('the heart', () => {
  it('quickens as Legs fall, from the onset rate at 25% to the empty rate at 0', () => {
    expect(heartBpm(FEEL.heartBelow)).toBeCloseTo(FEEL.bpmAtOnset, 6);
    expect(heartBpm(0)).toBeCloseTo(FEEL.bpmAtEmpty, 6);
    expect(heartBpm(0.1)).toBeGreaterThan(heartBpm(0.2));
    expect(heartBpm(0.9)).toBeCloseTo(FEEL.bpmAtOnset, 6);
  });
  it('never beats faster than the flash bound allows (3 a second)', () => {
    expect(FEEL.bpmAtEmpty / 60).toBeLessThanOrEqual(2.9);
  });
  it('is quiet when Legs are high and loud near empty', () => {
    expect(heartLoudness(FEEL.heartBelow)).toBeCloseTo(FEEL.heartQuiet, 6);
    expect(heartLoudness(0)).toBe(1);
    expect(heartLoudness(0.2)).toBeGreaterThan(heartLoudness(0.6));
  });

  it('the tunnel shows on every push, faint at full Legs and much darker later', () => {
    // Resting at 60% Legs: nothing. Pushing at 60%: a faint tunnel, so the effort is felt.
    expect(run(newBody(), { ...calm, legs: 0.6, burning: false }, 3).state.tunnel).toBe(0);
    const pushing = run(newBody(), { ...calm, legs: 0.6, burning: true }, 3).state;
    expect(pushing.tunnel).toBeCloseTo(effortTunnel(0.6), 2);
    // Any push shows it, even on full Legs (Stuart, 2026-11-28), but only faintly up there.
    expect(effortTunnel(1)).toBeCloseTo(FEEL.effortBase, 6);
    expect(FEEL.effortBase).toBeGreaterThan(0.1);
    expect(run(newBody(), { ...calm, legs: 1, burning: true }, 3).state.tunnel).toBeCloseTo(
      FEEL.effortBase,
      2,
    );
    // The darkening is kept for late: half the Legs gone is still under half the way there.
    expect(effortTunnel(0.5)).toBeLessThan((FEEL.effortBase + FEEL.tunnelMax) / 2);
    expect(effortTunnel(0.05)).toBeGreaterThan(2 * FEEL.effortBase);
    // By half Legs it is plainly there (Stuart, 2026-11-28: "at least at the halfway mark").
    expect(effortTunnel(0.5)).toBeGreaterThanOrEqual(0.45);
    // Monotone, above the resting tunnel all the way down, and the same at empty.
    for (let legs = 1; legs > 0.01; legs -= 0.05) {
      expect(effortTunnel(legs)).toBeGreaterThanOrEqual(steadyTunnel(legs));
      expect(effortTunnel(legs - 0.05)).toBeGreaterThanOrEqual(effortTunnel(legs));
    }
    expect(effortTunnel(0)).toBeCloseTo(FEEL.tunnelMax, 6);
    const eased = run(pushing, { ...calm, legs: 0.6, burning: false }, 4).state;
    expect(eased.tunnel).toBeLessThan(0.01);
  });

  it('thumps while burning Legs from three quarters down (Stuart: so you know you are pushing), not above', () => {
    expect(FEEL.heartBelow).toBe(0.75);
    expect(run(newBody(), { ...calm, legs: 0.9, burning: true }, 1).state.drive).toBe(0);
    expect(run(newBody(), { ...calm, legs: 0.6, burning: true }, 1).state.drive).toBe(1);
    expect(run(newBody(), { ...calm, legs: 0.2, burning: true }, 1).state.drive).toBe(1);
  });
  it('settles to silence over about three seconds when the player stops pushing', () => {
    const going = run(newBody(), { ...calm, legs: 0.1, burning: true }, 1).state;
    const stopped = { ...calm, legs: 0.1, burning: false };
    const mid = run(going, stopped, 1.5).state.drive;
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.8);
    expect(run(going, stopped, 3.2).state.drive).toBeLessThan(FEEL.silentBelow);
    expect(tempoScale(0)).toBeLessThan(tempoScale(1));
  });
  it('a rider sitting at empty, not pushing, ends up silent with the tunnel still narrow', () => {
    const rest = run(newBody(), { ...calm, legs: 0, burning: false }, 10).state;
    expect(rest.drive).toBe(0);
    expect(rest.tunnel).toBeCloseTo(FEEL.tunnelMax, 2);
  });
  it('the ref holding the rider hushes it at once', () => {
    const going = run(newBody(), { ...calm, legs: 0.1, burning: true }, 1).state;
    const held = stepBody(going, { ...calm, legs: 0.1, burning: true, held: true }, DT);
    expect(held.state.drive).toBe(0);
  });
});

describe('the swell', () => {
  it('is one smooth bump per beat: zero at the ends, one peak, never out of 0..1', () => {
    const period = 60 / FEEL.bpmAtEmpty;
    expect(swellEnvelope(0, period)).toBe(0);
    expect(swellEnvelope(period * 5, period)).toBe(0);
    let peaks = 0;
    let prev = 0;
    let rising = true;
    for (let t = 0; t <= period; t += 0.001) {
      const e = swellEnvelope(t, period);
      expect(e).toBeGreaterThanOrEqual(0);
      expect(e).toBeLessThanOrEqual(1);
      if (rising && e < prev - 1e-9) {
        peaks += 1;
        rising = false;
      } else if (!rising && e > prev + 1e-9) rising = true;
      prev = e;
    }
    expect(peaks).toBe(1);
  });
  it('is zero before the beat', () => {
    expect(swellEnvelope(-0.1, 0.5)).toBe(0);
  });
});

describe('the boost glow', () => {
  it('is none without boosts and stronger for two and three alight', () => {
    expect(glowTarget(0)).toBe(0);
    expect(glowTarget(1)).toBeGreaterThan(0);
    expect(glowTarget(2)).toBeGreaterThan(glowTarget(1));
    expect(glowTarget(3)).toBeGreaterThan(glowTarget(2));
    expect(glowTarget(3)).toBeLessThanOrEqual(1);
    expect(glowTarget(9)).toBe(glowTarget(3));
  });
  it('fades after the burn ends, keeping its tone while it fades', () => {
    const lit = run(newBody(), { ...calm, stack: 2, pad: true }, 1).state;
    expect(lit.glow).toBeGreaterThan(0.5);
    expect(lit.padTone).toBe(true);
    const fading = run(lit, { ...calm, stack: 0, pad: false }, 0.1).state;
    expect(fading.glow).toBeGreaterThan(0);
    expect(fading.glow).toBeLessThan(lit.glow);
    expect(fading.padTone).toBe(true);
    expect(run(lit, calm, 3).state.glow).toBeLessThan(0.01);
  });
  it('takes the tone of the latch while lit', () => {
    expect(run(newBody(), { ...calm, stack: 1, pad: false }, 0.5).state.padTone).toBe(false);
  });
});
