/**
 * What `stepRace` costs per step, as a workload a script can time (`npm run bench:step`). The
 * clock lives in the script (the lab never reads it); this only builds the same race every time:
 * `winters`, the prevailing wind, the shipped field, the competent persona at the controls, the
 * first `steps` steps. It returns a checksum so a run cannot be optimised away, and so two runs
 * can be seen to have ridden the same race.
 */
import { NO_MOVE, stepMove } from '../game/move';
import { createRace, stepRace } from '../game/race';
import { readRace } from '../game/raceRead';
import { rosterFor } from '../game/roster';
import type { Race, Rider } from '../game/types';
import { courseTrack } from './play';
import { makeBot } from './personas';
import { CALM } from '../sim';
import { courseDefinition } from '../track/courses';

export const BENCH_STEPS = 6000;

export function runStepBench(steps: number = BENCH_STEPS): number {
  const track = courseTrack('winters');
  const wind = courseDefinition('winters').winds[0]?.wind ?? CALM;
  const bot = makeBot('competent', 1);
  let race: Race = createRace(track, rosterFor(track.course), wind);
  for (let i = 0; i < steps && race.phase === 'racing'; i++) {
    const control = bot.act({ now: race, seen: race, track });
    race = stepRace(race, control, track);
  }
  return race.riders.reduce((sum, r: Rider) => sum + r.s + r.v + r.effort.legs, 0);
}

/**
 * The move's own cost: a function that does, `calls` times, the work a tactical tick does (read the race once, run the
 * transition once) on the race as it stands after `steps` steps, so the script can time it and
 * divide by 60 for what it adds to each step.
 */
export function tickBench(steps = 600): (calls: number) => number {
  const track = courseTrack('winters');
  const bot = makeBot('competent', 1);
  let race: Race = createRace(track, rosterFor(track.course), CALM);
  for (let i = 0; i < steps; i++) {
    race = stepRace(race, bot.act({ now: race, seen: race, track }), track);
  }
  const standing = race;
  return (calls) => {
    let state = NO_MOVE;
    for (let i = 0; i < calls; i++) state = stepMove(state, readRace(standing), i + 1);
    return state.tick;
  };
}
