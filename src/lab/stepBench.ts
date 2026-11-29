/**
 * What `stepRace` costs per step, as a workload a script can time (`npm run bench:step`). The
 * clock lives in the script (the lab never reads it); this only builds the same race every time:
 * `winters`, the prevailing wind, the shipped field, the competent persona at the controls, the
 * first `steps` steps. It returns a checksum so a run cannot be optimised away, and so two runs
 * can be seen to have ridden the same race.
 */
import { createRace, stepRace } from '../game/race';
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
