/**
 * Bigger fields, measured: one persona rides a race against a field of any size (`game/field.ts`)
 * and the study says how the racing differs in the numbers (how big the bunch is, how many groups
 * the road holds, how far apart they finish). It measures only; balance has not been run on the
 * bigger fields. `scripts/field-study.mjs` prints it.
 */
import { GAME } from '../game/config';
import { fieldPlan } from '../game/field';
import { raceCapSeconds, results, stepRace, createRace, type Result } from '../game/race';
import { readRace } from '../game/raceRead';
import { rosterFor } from '../game/roster';
import type { Race } from '../game/types';
import { pickWind } from '../sim';
import type { CourseId } from '../track/course';
import { drawWild } from '../track/wild';
import type { BotView } from './bots';
import { makeBot, type PersonaId } from './personas';
import { courseTrack } from './play';
import { deriveSeed } from './rng';

export interface FieldRaceOptions {
  readonly course: CourseId;
  /** How many riders: even, six to twenty. */
  readonly field: number;
  readonly seed: number;
  readonly persona: PersonaId;
}

/** The road once a second, until the first rider is home. */
export interface FieldSample {
  readonly time: number;
  /** Riders in the biggest group. */
  readonly bunch: number;
  /** Groups on the road (a rider alone is a group of one). */
  readonly groups: number;
  /** Riders in the player's group. */
  readonly playerGroup: number;
  /** The player's place on the road, 1 is the front. */
  readonly playerPlace: number;
  /** First rider to last, in seconds at the last rider's speed. */
  readonly spreadSeconds: number;
}

export interface FieldRace {
  readonly phase: Race['phase'];
  readonly table: readonly Result[];
  readonly samples: readonly FieldSample[];
  readonly playerPlace: number;
  /** Seconds between the winner and the second rider, the tenth-placed (or last) rider, and the last. */
  readonly margin: number;
  readonly lastGap: number;
  /** Riders home within two seconds of the winner (the winner included): the size of the sprint. */
  readonly sprint: number;
}

function sample(race: Race): FieldSample {
  const read = readRace(race);
  const racing = read.riders.filter((r) => r.group !== null);
  const front = racing[0];
  const back = racing[racing.length - 1];
  const me = read.riders.find((r) => r.isPlayer);
  return {
    time: race.time,
    bunch: Math.max(1, ...read.groups.map((g) => g.riders.length)),
    groups: Math.max(1, read.groups.length),
    playerGroup: me && me.group !== null ? (read.groups[me.group]?.riders.length ?? 1) : 1,
    playerPlace: 1 + read.riders.findIndex((r) => r.isPlayer),
    spreadSeconds: front && back ? (front.s - back.s) / Math.max(back.v, 5) : 0,
  };
}

/** One race: the persona against a field of `field`, in the wind and with the wild cards the seed draws. */
export function fieldRace(options: FieldRaceOptions): FieldRace {
  const track = courseTrack(options.course);
  const { course } = track;
  const seed = deriveSeed(options.seed, 'field', options.field);
  let race = createRace(
    track,
    rosterFor(course, fieldPlan(options.field)),
    pickWind(course.winds, seed),
    drawWild(course.wild, seed),
  );
  const bot = makeBot(options.persona, deriveSeed(seed, 'bot', options.persona));
  const history: Race[] = [race];
  const samples: FieldSample[] = [];
  const everySteps = Math.round(1 / GAME.dt);
  const maxSteps = raceCapSeconds(course) / GAME.dt;
  for (let step = 0; step < maxSteps && race.phase === 'racing'; step++) {
    const seen = history[Math.max(0, history.length - 1 - bot.delaySteps)] as Race;
    const view: BotView = { now: race, seen, track };
    race = stepRace(race, bot.act(view), track);
    history.push(race);
    if (history.length > bot.delaySteps + 2) history.shift();
    if (step % everySteps === 0 && race.riders.every((r) => r.finishTime === null)) {
      samples.push(sample(race));
    }
  }
  const table = results(race, track);
  const times = table.flatMap((r) => (r.totalTime === null ? [] : [r.totalTime]));
  const winner = times[0] ?? 0;
  return {
    phase: race.phase,
    table,
    samples,
    playerPlace: table.find((r) => r.isPlayer)?.place ?? table.length,
    margin: (times[1] ?? winner) - winner,
    lastGap: (times[times.length - 1] ?? winner) - winner,
    sprint: times.filter((t) => t - winner <= 2).length,
  };
}

export interface FieldStudy {
  readonly field: number;
  readonly races: number;
  /** Races the player finished (not thrown out, not timed out). */
  readonly finished: number;
  /** Means over every sample of every race. */
  readonly meanBunch: number;
  readonly meanGroups: number;
  readonly meanPlayerGroup: number;
  readonly meanSpreadSeconds: number;
  /** Means over the races. */
  readonly meanPlayerPlace: number;
  readonly playerWins: number;
  readonly meanMargin: number;
  readonly meanLastGap: number;
  readonly meanSprint: number;
  /** The share of the race the player spent in the front half of the field. */
  readonly frontHalfShare: number;
}

const mean = (values: readonly number[]): number =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

/** Many races at one field size, summed up. */
export function studyField(options: {
  readonly course: CourseId;
  readonly field: number;
  readonly seeds: readonly number[];
  readonly persona: PersonaId;
}): FieldStudy {
  const races = options.seeds.map((seed) => fieldRace({ ...options, seed }));
  const samples = races.flatMap((r) => r.samples);
  return {
    field: options.field,
    races: races.length,
    finished: races.filter((r) => r.phase === 'finished').length,
    meanBunch: mean(samples.map((s) => s.bunch)),
    meanGroups: mean(samples.map((s) => s.groups)),
    meanPlayerGroup: mean(samples.map((s) => s.playerGroup)),
    meanSpreadSeconds: mean(samples.map((s) => s.spreadSeconds)),
    meanPlayerPlace: mean(races.map((r) => r.playerPlace)),
    playerWins: races.filter((r) => r.playerPlace === 1).length,
    meanMargin: mean(races.map((r) => r.margin)),
    meanLastGap: mean(races.map((r) => r.lastGap)),
    meanSprint: mean(races.map((r) => r.sprint)),
    frontHalfShare: mean(samples.map((s) => (s.playerPlace <= options.field / 2 ? 1 : 0))),
  };
}
