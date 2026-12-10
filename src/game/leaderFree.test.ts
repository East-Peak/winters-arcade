import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { GAME } from './config';
import { cupBars, cupsKeptFrom } from './cups';
import { leaderFreeTrack, parseLeaderFree } from './leaderFree';
import { createRace, stepRace } from './race';

describe('leader free play-test', () => {
  it('requires the exact URL value and leaves defaults untouched', () => {
    for (const query of ['', 'leader', 'leader=off', 'leader=true'])
      expect(parseLeaderFree(new URLSearchParams(query))).toBe(false);
    expect(parseLeaderFree(new URLSearchParams('leader=free'))).toBe(true);
    const track = loadTrack('slice');
    expect(leaderFreeTrack(track, false)).toBe(track);
    expect(track.course.tactics).not.toBe(true);
    expect(GAME.pickups.leaderTakes).toBe(2);
  });
  it.each(['slice', 'winters'] as const)(
    'feeds a clear leader and removes denial display on %s',
    (id) => {
      const base = loadTrack(id);
      const track = leaderFreeTrack(base, true);
      let race = createRace(track);
      const cup = race.pickups[0]!;
      race = {
        ...race,
        riders: race.riders.map((r, i) => ({
          ...r,
          s: i === 0 ? cup.s - 1 : cup.s - 100 - i * 3,
          d: cup.d,
          v: 15,
          effort: { ...r.effort, matches: 1 },
        })),
      };
      expect(cupBars(race.riders, base.course)(race.riders[0]!, 0)).toBe('leader');
      expect(cupsKeptFrom(race, track, 0)).toBe(false);
      const next = stepRace(race, { steer: 0, action: false }, track);
      expect(next.events).toContainEqual(expect.objectContaining({ type: 'pickup', rider: 0 }));
      expect(GAME.pickups.leaderTakes).toBe(2);
    },
  );
  it('enables the existing move detector and chase allocation on the short course', () => {
    const track = leaderFreeTrack(loadTrack('slice'), true);
    let race = createRace(track);
    expect(race.riders[1]!.profile.tactics).toBeDefined();
    expect(race.riders[0]!.profile.ally).toBe('rose');
    race = {
      ...race,
      time: 10,
      riders: race.riders.map((r, i) => ({ ...r, s: i === 0 ? 600 : 500 - i, v: 15 })),
    };
    let chased = false;
    for (let i = 0; i < 180; i++) {
      race = stepRace(race, { steer: 0, action: false }, track);
      const chasers = race.allocation.roles.filter((r) => r === 'chase').length;
      expect(chasers).toBeLessThanOrEqual(2);
      chased ||= chasers > 0;
    }
    expect(race.move.move).not.toBeNull();
    expect(chased).toBe(true);
  });
});
