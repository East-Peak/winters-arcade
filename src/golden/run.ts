import { aiControl } from '../game/ai';
import { GAME } from '../game/config';
import { createRace, stepRace } from '../game/race';
import { newMoto } from '../game/moto';
import { ROSTER } from '../game/roster';
import type { Control, Race } from '../game/types';
import { variedRoster } from '../lab/variation';
import { sliceTrack } from '../lab/play';
import type { Track } from '../track';
import type { Fixture } from './fixtures';
import { makePlayer } from './players';

/** The player's race is called off at this many race seconds if it has not ended. */
export const MAX_SECONDS = 400;

export interface StepInfo {
  /** Steps completed once this one is done: 1 for the first. */
  readonly step: number;
  /** The race this step started from. */
  readonly before: Race;
  /** What every rider was given this step, in roster order (index 0 is the player). */
  readonly controls: readonly Control[];
  readonly after: Race;
}

export interface Hooks {
  onStep?(info: StepInfo): void;
}

export interface Run {
  readonly track: Track;
  readonly start: Race;
  /** The race when `stepRace` stopped, or at the step cap. */
  readonly end: Race;
  readonly steps: number;
  /** Still racing when the cap was reached. */
  readonly timedOut: boolean;
}

function startingRace(fixture: Fixture): Race {
  const roster = fixture.roster === 'default' ? ROSTER : variedRoster(fixture.roster.varied);
  const race = createRace(roster);
  const placements = fixture.placements;
  if (!placements) return race;
  const riders = race.riders.map((r, i) => {
    const p = placements.find((placement) => placement.rider === i);
    return p
      ? {
          ...r,
          ...(p.s !== undefined && { s: p.s }),
          ...(p.d !== undefined && { d: p.d }),
          ...(p.v !== undefined && { v: p.v }),
        }
      : r;
  });
  return { ...race, riders, moto: newMoto((riders[0] as Race['riders'][number]).s) };
}

/**
 * Plays one fixture with `stepRace` until it stops. The AI's controls are asked of `aiControl`
 * exactly as `advance` does (it is pure), so a hook sees every rider's control for the step.
 */
export function runFixture(fixture: Fixture, hooks: Hooks = {}): Run {
  const track = sliceTrack();
  const player = makePlayer(fixture, track);
  const start = startingRace(fixture);
  let race = start;
  let step = 0;
  while (race.phase === 'racing' && step < MAX_SECONDS / GAME.dt) {
    race = player.prepare(race);
    const mine = player.control(race);
    const controls = race.riders.map((_, i) => (i === 0 ? mine : aiControl(i, race, track)));
    const after = stepRace(race, mine, track);
    step++;
    hooks.onStep?.({ step, before: race, controls, after });
    race = after;
  }
  return { track, start, end: race, steps: step, timedOut: race.phase === 'racing' };
}
