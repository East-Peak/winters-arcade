import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { GAME } from './config';
import { stepMoto } from './moto';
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
