import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { GAME } from './config';
import { patrolOffset, stepMoto } from './moto';
import type { Moto } from './types';

describe('the ref arrives for a bust', () => {
  it('is at the rider’s shoulder well inside the hold, from the furthest range it can bust', () => {
    // The ref can only bust within motoRange; it may be that far ahead, and a lane across.
    let moto: Moto = {
      offset: TUNING.centerline.motoRange,
      s: 1500 + TUNING.centerline.motoRange,
      d: GAME.moto.lane,
      suspicion: 0,
      closeCalls: [],
      watching: true,
      glareLeft: 0,
    };
    const playerD = -0.5;
    let t = 0;
    const dt = 1 / 60;
    const alongside = () =>
      Math.abs(moto.offset - GAME.moto.alongsideAhead) < 0.5 &&
      Math.abs(moto.d - (playerD - GAME.moto.alongsideGap)) < 0.3;
    while (!alongside() && t < 5) {
      moto = stepMoto(moto, { playerS: 1500, playerD, busting: true, dt });
      t += dt;
    }
    expect(t).toBeLessThan(TUNING.penalty.holdTime * 0.7);
  });
});

/** One full cycle of the patrol, sampled every metre of the player's progress. */
function cycle(suspicion: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < GAME.moto.period; s++) out.push(patrolOffset(s, suspicion));
  return out;
}

describe('the ref patrols both sides of the player', () => {
  const range = TUNING.centerline.motoRange;

  it('swings from well ahead to well behind and back', () => {
    const offsets = cycle(0);
    expect(Math.max(...offsets)).toBeGreaterThan(50);
    expect(Math.min(...offsets)).toBeLessThan(-30);
  });

  it('is in bust range a bit under 60% of the cycle at zero suspicion, out of it the rest', () => {
    const share = cycle(0).filter((o) => Math.abs(o) <= range).length / GAME.moto.period;
    expect(share).toBeGreaterThanOrEqual(0.55);
    expect(share).toBeLessThanOrEqual(0.62);
  });

  it('is up the road, in the forward view, for about half of the cycle', () => {
    const ahead = cycle(0).filter((o) => o > 0).length / GAME.moto.period;
    expect(ahead).toBeGreaterThanOrEqual(0.4);
    expect(ahead).toBeLessThanOrEqual(0.6);
  });

  it('tightens with suspicion: the band closes on the player and never leaves range', () => {
    const width = (susp: number): number => {
      const o = cycle(susp);
      return Math.max(...o) - Math.min(...o);
    };
    expect(width(3)).toBeLessThan(width(0));
    expect(width(GAME.moto.maxSuspicion)).toBeLessThan(width(3));
    const tight = cycle(GAME.moto.maxSuspicion);
    expect(Math.max(...tight.map(Math.abs))).toBeLessThanOrEqual(20 + 1e-9);
    expect(Math.min(...tight)).toBeLessThan(0); // still passes through the bunch's position
  });

  it('is a pure function of where the player is', () => {
    expect(patrolOffset(1234, 2)).toBe(patrolOffset(1234, 2));
  });
});

describe('the ref arrives for a bust from either end of the patrol', () => {
  const arrival = (start: number): number => {
    let moto: Moto = {
      offset: start,
      s: 1500 + start,
      d: GAME.moto.lane,
      suspicion: 0,
      closeCalls: [],
      watching: true,
      glareLeft: 0,
    };
    const playerD = -0.5;
    const dt = 1 / 60;
    let t = 0;
    while (
      (Math.abs(moto.offset - GAME.moto.alongsideAhead) >= 0.5 ||
        Math.abs(moto.d - (playerD - GAME.moto.alongsideGap)) >= 0.3) &&
      t < 5
    ) {
      moto = stepMoto(moto, { playerS: 1500, playerD, busting: true, dt });
      t += dt;
    }
    return t;
  };

  it('from the furthest point ahead and the furthest point behind, inside the hold', () => {
    const offsets = cycle(0);
    for (const far of [Math.max(...offsets), Math.min(...offsets)]) {
      expect(arrival(far)).toBeLessThan(TUNING.penalty.holdTime * 0.7);
    }
  });
});

describe('the ref passes the bunch in its own lane', () => {
  it('stays left of the yellow line as its offset crosses zero', () => {
    let moto: Moto = {
      offset: 20,
      s: 20,
      d: GAME.moto.lane,
      suspicion: 0,
      closeCalls: [],
      watching: true,
      glareLeft: 0,
    };
    let crossed = false;
    for (let i = 0; i < 6000; i++) {
      moto = stepMoto(moto, { playerS: i * 0.2, playerD: 1.8, busting: false, dt: 1 / 60 });
      if (Math.abs(moto.offset) < 1) {
        crossed = true;
        expect(moto.d).toBeLessThan(TUNING.centerline.overLineD);
      }
    }
    expect(crossed).toBe(true);
  });
});
