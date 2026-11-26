import { describe, expect, it } from 'vitest';
import { AI } from './ai';
import { ceilingBehind } from './brake';
import { GAME } from './config';
import { scene, type Spot } from './testScene';

/*
 * The speed a rider can still be doing and slow to a wheel's speed, at a stated deceleration,
 * by the time it is a bump length behind it. Used twice: by an AI rider looking ahead (its own
 * gentle limit and range) and by the road for everyone (the emergency limit, see race.ts).
 */

const rider = (extra: Partial<Spot> = {}): Spot => ({ s: 100, d: 2.0, v: 20, ...extra });
const wheel = (gap: number, v: number, d = 2.0): Spot => ({ s: 100 + gap, d, v });
const player = { s: 0, d: 1.8 };

const ceiling = (spots: Spot[], decel = 6, range = Infinity, me = 1): number => {
  const race = scene([player, ...spots]);
  return ceilingBehind(race.riders[me]!, race.riders, decel, { range });
};

describe('the speed ceiling behind a slower wheel', () => {
  it('is the wheel speed when the rider is already a bump length behind it', () => {
    expect(ceiling([rider(), wheel(GAME.bump.length, 8)])).toBeCloseTo(8);
  });

  it('is what constant braking can shed in the room left: sqrt(v² + 2·a·room)', () => {
    const room = 10;
    expect(ceiling([rider(), wheel(GAME.bump.length + room, 8)], 6)).toBeCloseTo(
      Math.sqrt(8 * 8 + 2 * 6 * room),
    );
  });

  it('lets a rider keep going as fast as it likes while there is room (the ceiling is above its speed)', () => {
    expect(ceiling([rider({ v: 12 }), wheel(60, 8)], 6)).toBeGreaterThan(12);
  });

  it('is nothing for a wheel that is faster, or no slower', () => {
    expect(ceiling([rider({ v: 10 }), wheel(5, 12)])).toBe(Infinity);
    expect(ceiling([rider({ v: 10 }), wheel(5, 10)])).toBe(Infinity);
  });

  it('is nothing for a wheel behind, and for none at all', () => {
    expect(ceiling([rider(), wheel(-5, 4)])).toBe(Infinity);
    expect(ceiling([rider()])).toBe(Infinity);
  });

  it('is nothing for a wheel out of the bump width across: the rider can go round', () => {
    expect(ceiling([rider(), wheel(5, 4, 2.0 + GAME.bump.width)])).toBe(Infinity);
    expect(ceiling([rider(), wheel(5, 4, 2.0 + GAME.bump.width - 0.01)])).toBeLessThan(Infinity);
  });

  it('looks only as far as the range it is given', () => {
    expect(ceiling([rider(), wheel(30, 4)], 6, 20)).toBe(Infinity);
    expect(ceiling([rider(), wheel(30, 4)], 6, 40)).toBeLessThan(Infinity);
  });

  it('takes the tightest of several wheels', () => {
    const near = ceiling([rider(), wheel(6, 12), wheel(20, 2)]);
    expect(near).toBeCloseTo(
      Math.min(ceiling([rider(), wheel(6, 12)]), ceiling([rider(), wheel(20, 2)])),
    );
  });

  it('is never below the wheel speed, even inside the bump length', () => {
    expect(ceiling([rider(), wheel(1, 5)])).toBeCloseTo(5);
  });

  it('brakes in time: riding the ceiling at its own deceleration never gets closer than a bump length', () => {
    const decel = AI.brakeDecel;
    let s = 0;
    let v = 20;
    const wheelV = 6;
    let wheelS = 60;
    for (let i = 0; i < 20 * 60; i++) {
      const room = wheelS - s - GAME.bump.length;
      const cap = Math.sqrt(wheelV * wheelV + 2 * decel * Math.max(0, room));
      v = Math.max(Math.min(v, cap), v - decel * GAME.dt);
      s += v * GAME.dt;
      wheelS += wheelV * GAME.dt;
    }
    expect(wheelS - s).toBeGreaterThanOrEqual(GAME.bump.length - 1e-6);
    expect(v).toBeCloseTo(wheelV, 1);
  });
});

describe('the ceiling for a rider who is steering', () => {
  const near = (look: { lateral?: number; spare?: number }, v = 20, gap = 12, wv = 8, d = 2.0) => {
    const race = scene([player, rider({ v }), wheel(gap, wv, d)]);
    return ceilingBehind(race.riders[1]!, race.riders, 30, look);
  };

  it('leaves out a wheel the rider has steered clear of by the time it reaches it', () => {
    expect(near({ lateral: 0 })).toBeLessThan(Infinity);
    expect(near({ lateral: 5.4 })).toBe(Infinity); // out at full steer: clear in 0.09 s, contact in 0.9 s
    expect(near({ lateral: -5.4 })).toBe(Infinity);
    expect(near({ lateral: 0.2 })).toBeLessThan(Infinity); // drifting: still in line at contact
  });

  it('measures the way out from the wheel: steering toward it does not clear it', () => {
    // The wheel is to the right of the rider: steering right closes on it, left opens.
    expect(near({ lateral: 5.4 }, 20, 12, 8, 2.3)).toBeLessThan(Infinity);
    expect(near({ lateral: -5.4 }, 20, 12, 8, 2.3)).toBe(Infinity);
  });

  it('with spare time, leaves out a wheel the rider can still steer clear of at full steer', () => {
    // 20 vs 8 at 12 m: contact in about 0.8 s, a full steer takes 0.09 s.
    expect(near({ spare: 0.05 })).toBe(Infinity);
    // 20 vs 8 at 2.7 m: contact is immediate, nothing to spare.
    expect(near({ spare: 0.05 }, 20, GAME.bump.length + 0.2)).toBeLessThan(Infinity);
  });
});
