import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { createRace, stepRace } from '../game/race';
import { makeBot } from './personas';
import { courseTrack } from './play';
import { raceSeed } from './plan';
import { deriveSeed } from './rng';
import { variedRoster } from './variation';

const track = courseTrack('slice');

/** Episodes, over `seeds` varied-roster races, in which two riders sat stuck for over `longerThan` s. */
function stuckEpisodes(seeds: number, longerThan: number): { perRace: number; longest: number } {
  let episodes = 0;
  let longest = 0;
  for (let i = 0; i < seeds; i++) {
    const seed = raceSeed(1, i);
    let race = createRace(track, variedRoster(seed, track.course));
    const bot = makeBot('competent', deriveSeed(seed, 'bot', 'competent'));
    const history = [race];
    const stuck = new Map<number, number>();
    const settle = (t: number): void => {
      longest = Math.max(longest, t);
      if (t > longerThan) episodes++;
    };
    for (let step = 0; step < 120 / GAME.dt && race.phase === 'racing'; step++) {
      const before = race;
      const seen = history[Math.max(0, history.length - 1 - bot.delaySteps)]!;
      race = stepRace(race, bot.act({ now: race, seen, track }), track);
      history.push(race);
      if (history.length > bot.delaySteps + 2) history.shift();
      for (let a = 0; a < race.riders.length; a++) {
        for (let b = a + 1; b < race.riders.length; b++) {
          const [x, y] = [race.riders[a]!, race.riders[b]!];
          const [px, py] = [before.riders[a]!, before.riders[b]!];
          const alongside =
            Math.abs(x.s - y.s) < GAME.bump.length && Math.abs(x.d - y.d) < GAME.bump.width + 0.05;
          const frozen = x.d === px.d && y.d === py.d;
          const gaining = Math.abs(x.s - y.s - (px.s - py.s)) >= 0.3 * GAME.dt;
          const key = a * 10 + b;
          if (alongside && frozen && !gaining) stuck.set(key, (stuck.get(key) ?? 0) + GAME.dt);
          else {
            settle(stuck.get(key) ?? 0);
            stuck.set(key, 0);
          }
        }
      }
    }
    for (const t of stuck.values()) settle(t);
  }
  return { perRace: episodes / seeds, longest };
}

describe('doors, over varied rosters', () => {
  // The default roster hides this: the reviewer found riders "alongside and frozen" for 14 to 23 s
  // over 200 varied rosters. Most of that is two riders passing slowly at 0.5 to 0.55 m (they
  // hold their lanes and one gains a metre a second), which is not a lock. A lock is alongside,
  // frozen across, and not gaining on each other: that happens in about one race in fifty, for
  // longer than 5 s (measured 0.02 an episode a race over 500 seeds), and this keeps it there.
  it('leaves no more than one race in ten with two riders stuck abreast for over 5 s', () => {
    expect(stuckEpisodes(100, 5).perRace).toBeLessThanOrEqual(0.1);
  }, 60_000);

  it('can see a lock when the riders never give way (the guard is not hollow)', () => {
    const bump = GAME.bump as { yieldAmongAi: number };
    const saved = bump.yieldAmongAi;
    bump.yieldAmongAi = 0;
    try {
      expect(stuckEpisodes(100, 5).perRace).toBeGreaterThan(0.1);
    } finally {
      bump.yieldAmongAi = saved;
    }
  }, 60_000);
});
