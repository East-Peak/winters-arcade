import { describe, expect, it } from 'vitest';
import { createRace, stepRace } from '../game/race';
import { rosterFor, ROSTER } from '../game/roster';
import type { Race, Rider } from '../game/types';
import { loadTrack } from '../track/courses';
import { realHeadingAt } from '../track/query';
import { makeBot } from './personas';

const track = loadTrack('winters');
const LEAD_S = 500;
const heading = realHeadingAt(track, LEAD_S);
const roster = rosterFor(track.course, ROSTER);
/** Diesel (lane 1.3) leads when the shelter is to his right; feather (lane 2.2) when it is to his left. */
const leaderFor = (towardRight: boolean): number =>
  roster.findIndex((p) => p.id === (towardRight ? 'diesel' : 'feather'));

/** The player (a bot) six metres behind a rider who leads, straight behind him; the rest far back. */
function startLine(towardRight: boolean): Race {
  // Room to be sheltered: the legal road runs out on the yellow-line side.
  const lane = towardRight ? 1.3 : 2.2;
  const LEADER = leaderFor(towardRight);
  const wind = {
    from: ((((heading * 180) / Math.PI + (towardRight ? -90 : 90)) % 360) + 360) % 360,
    speed: 5,
  };
  const base = createRace(track, undefined, wind);
  const riders = base.riders.map((r, i): Rider => {
    if (i === LEADER) return { ...r, s: LEAD_S, d: lane, v: 20 };
    if (i === 0) return { ...r, s: LEAD_S - 6, d: lane, v: 20 };
    return { ...r, s: 60 - i * 12, d: 2, v: 12 };
  });
  return { ...base, riders };
}

describe('the lab bots follow the shelter, not just the wheel', () => {
  for (const towardRight of [true, false]) {
    it(`sit downwind of the wheel when the wind blows toward the ${towardRight ? 'right' : 'left'}`, () => {
      let race = startLine(towardRight);
      const LEADER = leaderFor(towardRight);
      const bot = makeBot('expert', 7, {});
      let sheltered = 0;
      let counted = 0;
      let offset = 0;
      for (let i = 0; i < 360; i++) {
        const control = bot.act({ now: race, seen: race, track });
        race = stepRace(race, control, track);
        if (i < 120) continue;
        counted++;
        const me = race.riders[0] as Rider;
        if (me.draft > 0 && me.leader === LEADER) {
          sheltered++;
          offset += me.d - (race.riders[LEADER] as Rider).d;
        }
      }
      expect(sheltered / counted).toBeGreaterThan(0.6);
      const mean = offset / Math.max(sheltered, 1);
      expect(towardRight ? mean : -mean).toBeGreaterThan(0.3);
    });
  }
});
