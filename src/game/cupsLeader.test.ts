import { afterEach, describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import type { Race } from './types';

const track = loadTrack('slice');
const pickups = GAME.pickups as { leaderTakes: number };
afterEach(() => {
  pickups.leaderTakes = 1;
});

/** The player rides onto the first cup (430 m, 2.6 m right); rider 1 is `ahead` metres up the road, off its line. */
function atCup(ahead: number): Race {
  const race = createRace(track);
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0
        ? { ...r, s: 425, d: 2.6, v: 15, effort: { ...r.effort, matches: 1 } }
        : i === 1
          ? { ...r, s: 425 + ahead, d: 0.9, v: 15 }
          : { ...r, s: 100 - i * 5 },
    ),
  };
}
/** Who took the first cup within a second, or -1. */
function taker(race: Race): number {
  let r = race;
  for (let i = 0; i < 60; i++) {
    r = stepRace(r, { steer: 0, action: false }, track);
    const pickup = r.events.find((e) => e.type === 'pickup');
    if (pickup && pickup.type === 'pickup') return pickup.rider;
  }
  return -1;
}

describe('cups and the rider leading the race', () => {
  it('as shipped, the first rider through takes the cup, leading or not', () => {
    expect(GAME.pickups.leaderTakes).toBe(1);
    expect(taker(atCup(-200))).toBe(0);
    expect(taker(atCup(40))).toBe(0);
  });

  it('with the option off, the rider leading the race leaves the cup on the road', () => {
    pickups.leaderTakes = 0;
    expect(taker(atCup(-200))).toBe(-1);
  });

  it('and any rider who is not leading still takes it', () => {
    pickups.leaderTakes = 0;
    expect(taker(atCup(40))).toBe(0);
  });
});
