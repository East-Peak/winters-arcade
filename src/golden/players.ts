import { GAME } from '../game/config';
import type { Control, Race, Rider } from '../game/types';
import type { Track } from '../track';
import type { BotView } from '../lab/bots';
import { dropPlayer } from '../lab/drop';
import { createIncident, withIncident } from '../lab/incidents';
import { makeBot } from '../lab/personas';
import { deriveSeed } from '../lab/rng';
import type { Fixture } from './fixtures';
import { SCRIPTS } from './scripts';

/**
 * The player's side of one fixture. `prepare` is where the lab sets the world up before a
 * step (a drop, a forced bust); `control` is what the player does in it. Built from the
 * fixture alone, so the same fixture always plays the same.
 */
export interface Player {
  prepare(race: Race): Race;
  control(race: Race): Control;
}

function dropAt(at: 'summit' | 'kite', track: Track): number {
  return at === 'summit'
    ? track.landmarks.summit
    : track.landmarks.finish - GAME.lastKilometre.before;
}

export function makePlayer(fixture: Fixture, track: Track): Player {
  const { player } = fixture;
  if ('script' in player) {
    const script = SCRIPTS[player.script];
    return { prepare: (race) => race, control: (race) => script(race, track) };
  }

  const bot = makeBot(player.persona, deriveSeed(player.seed, 'bot', player.persona));
  const incident = fixture.incident ? createIncident(fixture.incident, track) : null;
  const at = fixture.drop ? dropAt(fixture.drop.at, track) : null;
  let dropped = false;
  // The race as the bot last saw it, for personas that react late.
  const history: Race[] = [];

  return {
    prepare(race) {
      let now = race;
      const me = now.riders[0] as Rider;
      if (fixture.drop && at !== null && !dropped && me.s >= at) {
        dropped = true;
        now = dropPlayer(now, track, fixture.drop.seconds).race;
        history.length = 0;
      }
      return incident ? incident.patch(now) : now;
    },
    control(race) {
      history.push(race);
      if (history.length > bot.delaySteps + 2) history.shift();
      const seen = history[Math.max(0, history.length - 1 - bot.delaySteps)] as Race;
      const view: BotView = { now: race, seen, track };
      const base = bot.act(view);
      return incident ? withIncident(incident, view, base) : base;
    },
  };
}
