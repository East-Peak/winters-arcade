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

  /** The player alone on lap two, between cup-a and cup-b, 15 m short of cup-b (d 2.5). */
  const onLapTwo = (cupTaken: boolean): Race => {
    const race = createRace(track, ROSTER);
    return {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0
          ? { ...r, s: 665, d: 3.0, v: 16, effort: { ...r.effort, matches: 0 } }
          : { ...r, s: 20 + i * 4 },
      ),
      pickups: race.pickups.map((p, i) => ({ ...p, taken: i === 1 && cupTaken })),
    };
  };
  const steer = (persona: Parameters<typeof makeBot>[0], cupTaken: boolean): number => {
    const now = onLapTwo(cupTaken);
    return makeBot(persona, 3).act({ now, seen: now, track }).steer;
  };

  it('sees the cup ahead on lap two, as the cup-hunter and a skilled rider would', () => {
    for (const persona of ['cup-hunter', 'expert', 'competent'] as const) {
      // On offer, the cup changes where the bot steers.
      expect(steer(persona, false), persona).not.toBe(steer(persona, true));
    }
  });

  it('still goes for the bottle at a zone whose bottle it has not had, having taken an earlier one', () => {
    const steerAt = (taken: string[]): number => {
      const race = createRace(track, ROSTER);
      const now: Race = {
        ...race,
        riders: race.riders.map((r, i) =>
          i === 0 ? { ...r, s: 215, d: 1.5, v: 16, bottlesTaken: taken } : { ...r, s: 20 + i * 4 },
        ),
      };
      return makeBot('casual', 3).act({ now, seen: now, track }).steer;
    };
    // Not yet handed the second zone's bottle: it pulls toward the soigneurs' side.
    expect(steerAt(['feed-a#0'])).toBeGreaterThan(steerAt(['feed-a#0', 'feed-b#0']));
  });
});
