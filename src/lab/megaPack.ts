import type { Track } from '../track/types';
/** Browser-free experiment, using the actual compiled Cats Hill and shipped rules. */
import game from '../../courses-src/cats-hill-classic/out/game.json';
import road from '../../courses-src/cats-hill-classic/out/road.json';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import type { RoadFile } from '../courseDraft/types';
import { fieldPlan } from '../game/field';
import { rosterFor } from '../game/roster';
import { results, createRace, raceCapSeconds, settleRace, stepRace } from '../game/race';
import { GAME } from '../game/config';
import type { Race } from '../game/types';
import { makeBot } from './personas';

const compiled = buildCompiledCourse('cats-hill-classic', game as CompiledGame, road as RoadFile);
const track = compiled.build(compiled.course.laps);
export function megaRace(size: 12 | 20 | 30 | 40) {
  return {
    track,
    race: createRace(
      track,
      rosterFor(track.course, fieldPlan(size, size > 20 ? { megaPack: true } : undefined)),
    ),
  };
}

/** Throws on nonfinite motion; reports real finish stamps, never projected classifications. */
export function smokeMegaPack(size: 30 | 40, seed: number) {
  let { race } = megaRace(size);
  const bot = makeBot('expert', seed);
  const stalled = Array<number>(size).fill(0);
  const shoulder = Array<number>(size).fill(0);
  let maxStall = 0;
  let maxAiShoulder = 0;
  let aiShoulderSteps = 0;
  let aiSteps = 0;
  const place = (r: Race): number => r.riders.filter((a) => a.s > r.riders[0]!.s).length + 1;
  const initialPlace = place(race);
  let bestPlace = initialPlace;
  const watch = (before: Race, after: Race): void => {
    bestPlace = Math.min(bestPlace, place(after));
    after.riders.forEach((r, i) => {
      if (![r.s, r.d, r.v, r.effort.legs, r.finishTime ?? 0].every(Number.isFinite))
        throw new Error(`nonfinite rider ${i}, seed ${seed}`);
      if (r.finishTime !== null) return;
      stalled[i] = r.s - before.riders[i]!.s < GAME.dt ? stalled[i]! + GAME.dt : 0;
      maxStall = Math.max(maxStall, stalled[i]!);
      if (i === 0) return;
      aiSteps++;
      if (r.offRoad) aiShoulderSteps++;
      shoulder[i] = r.offRoad ? shoulder[i]! + GAME.dt : 0;
      maxAiShoulder = Math.max(maxAiShoulder, shoulder[i]!);
    });
  };
  while (race.phase === 'racing' && race.time < raceCapSeconds(track.course)) {
    const before = race;
    race = stepRace(race, bot.act({ now: race, seen: race, track }), track);
    watch(before, race);
  }
  if (race.phase !== 'finished')
    throw new Error(`player did not finish: ${race.phase}, seed ${seed}`);
  race = settleRace(race, track, undefined, watch);
  if (race.riders.some((r) => r.finishTime === null))
    throw new Error(`unfinished riders, seed ${seed}`);
  const finishTimes = race.riders.map((r) => r.finishTime!);
  const winner = megaWinner(race, track);
  return {
    size,
    seed,
    winner,
    finishTimes,
    spread: Math.max(...finishTimes) - Math.min(...finishTimes),
    maxStall,
    maxAiShoulder,
    aiShoulderShare: aiShoulderSteps / aiSteps,
    playerGained: initialPlace - bestPlace,
  };
}

/** Use the game's classification (including penalties), not just raw finish stamps. */
export function megaWinner(race: Race, course: Track): string {
  return results(race, course)[0]!.id;
}
