import { describe, expect, it } from 'vitest';
import { createRace, stepRace } from '../game/race';
import { ROSTER } from '../game/roster';
import type { Race } from '../game/types';
import { loopTrack } from '../test/loopCourse';
import { makeBot } from './personas';

const track = loopTrack(2);

describe('a lab bot on a course of two laps', () => {
  it('is taken at every zone by a human-like bot as well', () => {
    const bot = makeBot('competent', 7);
    let race = createRace(track, ROSTER);
    const seen: Race[] = [race];
    for (let i = 0; i < 400 * 60 && race.phase === 'racing'; i++) {
      const lagged = seen[Math.max(0, seen.length - 1 - bot.delaySteps)] as Race;
      race = stepRace(race, bot.act({ now: race, seen: lagged, track }), track);
      seen.push(race);
      if (seen.length > bot.delaySteps + 2) seen.shift();
    }
    expect(race.riders[0]?.bottlesTaken).toEqual(['feed-a#0', 'feed-b#0', 'feed-a#1', 'feed-b#1']);
  });
});
