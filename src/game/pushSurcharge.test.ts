import { afterEach, describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import type { Race, Rider } from './types';

const track = loadTrack('slice');
const surcharge = GAME.push.surcharge as { rate: number; after: number; rest: number };
const shipped = { ...surcharge };
afterEach(() => Object.assign(surcharge, shipped));

const me = (race: Race): Rider => race.riders[0] as Rider;
/** Rides `seconds` with push held or not; the rider is alone on the road so nothing else differs. */
function ride(race: Race, seconds: number, push: boolean): Race {
  let r = race;
  for (let i = 0; i < Math.round(seconds / GAME.dt); i++) {
    r = stepRace(r, { steer: 0, action: false, push }, track);
  }
  return r;
}
const alone = (): Race => {
  const race = createRace(track);
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0 ? { ...r, s: 400, effort: { ...r.effort, legs: 1 } } : { ...r, s: 20 - i * 4 },
    ),
  };
};
const spent = (seconds: number, from: Race = alone()): number =>
  me(from).effort.legs - me(ride(from, seconds, true)).effort.legs;

describe('the continuous-push surcharge', () => {
  it('is off as shipped: pushing costs what it always did', () => {
    expect(shipped.rate).toBe(0);
    const plain = spent(6);
    surcharge.after = 0;
    expect(spent(6)).toBe(plain);
  });

  it('counts how long a rider has pushed without a break', () => {
    const race = ride(alone(), 3, true);
    expect(me(alone()).pushLoad).toBe(0);
    expect(me(race).pushLoad).toBeCloseTo(3, 6);
  });

  it('costs nothing extra until the rider has pushed for `after` seconds, then more every second', () => {
    const plain2 = spent(2);
    const plain6 = spent(6);
    Object.assign(surcharge, { rate: 0.5, after: 2, rest: 1 });
    expect(spent(2)).toBeCloseTo(plain2, 9);
    expect(spent(6)).toBeGreaterThan(plain6 * 1.3);
  });

  it('lets go at `rest` seconds per second off the push, so a real break makes the next push fresh', () => {
    Object.assign(surcharge, { rate: 0.5, after: 2, rest: 1 });
    /** The same rider with full Legs again, so only the push load differs between the arms. */
    const topUp = (race: Race): Race => ({
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, effort: { ...r.effort, legs: 1 } } : r)),
    });
    const tired = topUp(ride(alone(), 4, true));
    const noBreak = spent(2, tired);
    const rested = topUp(ride(tired, 6, false));
    expect(me(rested).pushLoad).toBe(0);
    const afterBreak = spent(2, rested);
    expect(afterBreak).toBeLessThan(noBreak * 0.8);
    // A one-second breather is not a break.
    const breather = topUp(ride(tired, 1, false));
    expect(me(breather).pushLoad).toBeCloseTo(3, 6);
    expect(spent(2, breather)).toBeGreaterThan(afterBreak * 1.1);
  });
});
