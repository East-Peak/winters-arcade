import { finishLine, type CourseId } from '../../track/course';
import { realRoots, type OverrideRoots } from '../overrides';
import type { PersonaId } from '../personas';
import { raceSeed } from '../plan';
import { courseTrack, playRace, type RaceRecord } from '../play';
import type { StyleId } from '../styles';
import { lapsOf } from './field';
import { withOverrides } from './knobs';
import { raceQuality, type RaceQuality } from './quality';
import { createTracer, type RaceTrace } from './trace';

/** What a league race is ridden on: the course, and the two sizes that are about to grow. */
export interface Setup {
  readonly course: CourseId;
  /** Riders, the player included; the shipped field when absent. */
  readonly field?: number;
  /** Laps; the course's own when absent. */
  readonly laps?: number;
}

/** Races `from` (inclusive) to `to` (exclusive) of one style on one setup, under one tuning. */
export interface LeagueJob extends Setup {
  readonly style: PersonaId | StyleId;
  readonly from: number;
  readonly to: number;
  /** The master seed: race `i` is `raceSeed(seed, i)`, as everywhere in the lab. */
  readonly seed: number;
  /** `--set` specs in force for these races only. */
  readonly set: readonly string[];
  /** A variant of the style: more specs on top of `set` (the rider's own policy), and its name in the table. */
  readonly policy?: readonly string[];
  readonly as?: string;
}

const specs = (job: LeagueJob): string[] => [...job.set, ...(job.policy ?? [])];

export interface ToldRace {
  readonly record: RaceRecord;
  readonly trace: RaceTrace;
  readonly quality: RaceQuality;
}

function rideOne(job: LeagueJob, index: number): ToldRace {
  const line = finishLine(lapsOf(courseTrack(job.course), job.laps).course).at;
  const tracer = createTracer(line);
  const record = playRace({
    seed: raceSeed(job.seed, index),
    persona: job.style,
    course: job.course,
    onStep: tracer.onStep,
    ...(job.field !== undefined && { field: job.field }),
    ...(job.laps !== undefined && { laps: job.laps }),
  });
  const trace = tracer.trace();
  const quality = raceQuality(record, trace);
  return { record, trace, quality: job.as === undefined ? quality : { ...quality, style: job.as } };
}

/** Plays one job and scores every race. Pure in the job: thread and order make no difference. */
export function runLeagueJob(job: LeagueJob, roots: OverrideRoots = realRoots()): RaceQuality[] {
  return withOverrides(specs(job), roots, () => {
    const out: RaceQuality[] = [];
    for (let i = job.from; i < job.to; i++) out.push(rideOne(job, i).quality);
    return out;
  });
}

/** Rides race `index` of a job again and keeps everything: for telling the race as a story. */
export function tellRace(
  job: LeagueJob,
  index: number,
  roots: OverrideRoots = realRoots(),
): ToldRace {
  return withOverrides(specs(job), roots, () => rideOne(job, index));
}
