import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import type { Race, Rider } from './types';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import { chaseBoost, chaseShare, raceSituation } from './situation';

/** The old rule, written out: the bonus grows with the gap from `from` to `full`. */
const share = (gap: number): number =>
  Math.min(1, (gap - GAME.chase.from) / (GAME.chase.full - GAME.chase.from));

describe('chaseBoost with a taper', () => {
  it('with the taper at exactly 1 it is the old number, bit for bit', () => {
    for (const gap of [null, 0, 0.8, 0.9, 1.1, 1.4, 3]) {
      const old = gap === null || !(gap > GAME.chase.from) ? 1 : 1 + GAME.chase.bonus * share(gap);
      expect(chaseBoost(gap, GAME.chase, 1)).toBe(old);
      expect(chaseBoost(gap)).toBe(old);
    }
  });

  it('scales the bonus, never the base power: half the taper is half the bonus, none is 1', () => {
    expect(chaseBoost(2, GAME.chase, 0.5)).toBeCloseTo(1 + 0.5 * GAME.chase.bonus, 12);
    expect(chaseBoost(2, GAME.chase, 0)).toBe(1);
  });

  it('the lab switch GAME.chase.taper at 0 gives full help all lap', () => {
    const track = loadTrack('winters');
    const chase = GAME.chase as { taper: number };
    const saved = chase.taper;
    try {
      expect(chaseShare(track, 3500)).toBe(0);
      chase.taper = 0;
      expect(chaseShare(track, 3500)).toBe(1);
    } finally {
      chase.taper = saved;
    }
    expect(chaseShare(loadTrack('slice'), 1500)).toBe(1);
  });
});

describe('the help on the winters lap', () => {
  const track = loadTrack('winters');

  /** The player at `s`, one rider `gap` seconds up the road, the rest far ahead. */
  function raceAt(s: number, gap: number): Race {
    const race = createRace(track);
    const v = 10;
    return {
      ...race,
      riders: race.riders.map((r, i) => {
        if (i === 0) return { ...r, s, d: 1.8, v } as Rider;
        if (i === 1) return { ...r, s: s + gap * v, d: 1.8, v } as Rider;
        return { ...r, s: s + 400 + 10 * i, d: 1.8, v } as Rider;
      }),
    };
  }
  const speedAfter = (race: Race): number =>
    (stepRace(race, { steer: 0, action: false }, track).riders[0] as Rider).v;

  it('reports, and pays, the full help early and none past the KOM', () => {
    expect(raceSituation(raceAt(500, 3), track).chase).toBe(1 + GAME.chase.bonus);
    expect(raceSituation(raceAt(3500, 3), track).chase).toBe(1);
    const mid = raceSituation(raceAt(3000, 3), track).chase;
    expect(mid).toBeCloseTo(1 + 0.5 * GAME.chase.bonus, 9);
  });

  it('the dropped rider is pushed along early and not at all after the KOM', () => {
    const chase = GAME.chase as { bonus: number };
    const late = speedAfter(raceAt(3500, 3));
    const early = speedAfter(raceAt(500, 3));
    const saved = chase.bonus;
    try {
      chase.bonus = 0;
      expect(speedAfter(raceAt(3500, 3))).toBe(late);
      expect(speedAfter(raceAt(500, 3))).toBeLessThan(early);
    } finally {
      chase.bonus = saved;
    }
  });
});
