import { COURSE_IDS, DEFAULT_COURSE_ID } from '../track/courses';
import type { CourseId } from '../track/course';
import { analyse, type Analysis } from './analysis';
import { applyOverrides, realRoots } from './overrides';
import { PERSONAS, type PersonaId } from './personas';
import { assemble, planJobs, runJob, selection, type Job, type LabResults } from './plan';
import type { RaceRecord } from './play';
import { renderReport } from './report';
import { SCENARIOS } from './scenarios';
import {
  ENFORCED_TARGETS,
  evaluateTargets,
  failingEnforced,
  invalidEnforced,
  openPinProblems,
  openPinReport,
  unmeasuredEnforced,
  type TargetResult,
} from './targets';

export type Only = 'all' | 'targets' | 'personas' | 'scenarios';

export interface LabOptions {
  /** The course every race is ridden on. */
  course: CourseId;
  races: number;
  seed: number;
  /** null = every persona. */
  personas: PersonaId[] | null;
  only: Only;
  /** null = the family `only` picks; else just these scenarios (and the personas named, none by default). */
  scenarios: string[] | null;
  /** Riders in every race, the player included; null = the shipped field. */
  field: number | null;
  set: string[];
  json: string | null;
  /** Put every race record in the JSON, not just the summaries. */
  raw: boolean;
  check: boolean;
  /** Worker threads: 0 = pick from the machine (at most 8). */
  workers: number;
}

export function defaultOptions(): LabOptions {
  return {
    course: DEFAULT_COURSE_ID,
    races: 500,
    seed: 1,
    personas: null,
    only: 'all',
    scenarios: null,
    field: null,
    set: [],
    json: null,
    raw: false,
    check: false,
    workers: 0,
  };
}

const ONLY: readonly Only[] = ['all', 'targets', 'personas', 'scenarios'];

/** Reads `npm run balance -- …`. Anything it does not recognise is an error. */
export function parseArgs(argv: readonly string[]): LabOptions {
  const o = defaultOptions();
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] as string;
    const value = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${flag} needs a value`);
      return v;
    };
    const count = (min: number): number => {
      const raw = value();
      const n = Number(raw);
      if (!Number.isInteger(n) || n < min) {
        throw new Error(
          `${flag} needs a ${min > 0 ? 'positive' : 'non-negative'} integer, got "${raw}"`,
        );
      }
      return n;
    };
    switch (flag) {
      case '--races':
        o.races = count(1);
        break;
      case '--seed':
        o.seed = count(0);
        break;
      case '--workers':
        o.workers = count(0);
        break;
      case '--persona': {
        const names = value().split(',');
        for (const n of names) {
          if (!(PERSONAS as readonly string[]).includes(n)) {
            throw new Error(`unknown persona "${n}" (one of ${PERSONAS.join(', ')})`);
          }
        }
        o.personas = names as PersonaId[];
        break;
      }
      case '--only': {
        const v = value();
        if (!(ONLY as readonly string[]).includes(v)) {
          throw new Error(`--only must be one of ${ONLY.join(', ')}, got "${v}"`);
        }
        o.only = v as Only;
        break;
      }
      case '--field':
        o.field = count(2);
        break;
      case '--scenario': {
        const ids = value().split(',');
        for (const id of ids) {
          if (!SCENARIOS.some((s) => s.id === id)) {
            throw new Error(
              `unknown scenario "${id}" (one of ${SCENARIOS.map((s) => s.id).join(', ')})`,
            );
          }
        }
        o.scenarios = ids;
        break;
      }
      case '--course': {
        const v = value();
        if (!(COURSE_IDS as readonly string[]).includes(v)) {
          throw new Error(`unknown course "${v}" (one of ${COURSE_IDS.join(', ')})`);
        }
        o.course = v as CourseId;
        break;
      }
      case '--set':
        o.set.push(value());
        break;
      case '--json':
        o.json = value();
        break;
      case '--raw':
        o.raw = true;
        break;
      case '--check':
        o.check = true;
        break;
      default:
        throw new Error(`unknown option ${flag}`);
    }
  }
  if (o.check && o.course !== 'slice') {
    throw new Error('--check holds the targets of the slice; other courses have none yet');
  }
  return o;
}

/** Runs a batch of jobs and returns each one's records, in job order. */
export type JobRunner = (jobs: readonly Job[]) => Promise<RaceRecord[][]>;

export interface LabRun {
  readonly text: string;
  readonly json: unknown;
  readonly targets: readonly TargetResult[];
  readonly exitCode: number;
  readonly analysis: Analysis;
}

/** The whole run, minus the threads and the files: plan, play, analyse, print. */
export async function execute(
  options: LabOptions,
  runJobs: JobRunner,
  timing?: () => string,
): Promise<LabRun> {
  const sel = selection(options);
  const jobs = planJobs(options, undefined, sel);
  const results = await runJobs(jobs);
  const lab: LabResults = assemble(options, sel, results, jobs);
  const analysis = analyse(lab);
  const targets = evaluateTargets(analysis.summaries);
  const misses = failingEnforced(targets);
  const unmeasured = unmeasuredEnforced(targets);
  const invalid = invalidEnforced(targets);
  const pinProblems = openPinProblems(targets);
  const text = renderReport({
    options,
    analysis,
    targets,
    ...(timing ? { timing: timing() } : {}),
  });
  const json = {
    options: { ...options, json: undefined, workers: undefined },
    overrides: options.set,
    selection: sel,
    targets,
    enforced: ENFORCED_TARGETS,
    enforcedMisses: misses.map((m) => m.id),
    enforcedUnmeasured: unmeasured.map((m) => m.id),
    enforcedInvalid: invalid.map((m) => m.id),
    openPins: openPinReport(targets),
    openPinProblems: pinProblems,
    personas: analysis.summaries.personas,
    scenarios: analysis.summaries.scenarios,
    baseline: analysis.baseline,
    pooledField: analysis.summaries.pooledField,
    ...(options.raw ? { raw: lab } : {}),
  };
  return {
    text,
    json,
    targets,
    analysis,
    exitCode:
      options.check &&
      (misses.length > 0 || unmeasured.length > 0 || invalid.length > 0 || pinProblems.length > 0)
        ? 1
        : 0,
  };
}

/** Runs jobs one after another in this thread (tests, and `--workers 1`). */
export const inlineRunner =
  (options: LabOptions): JobRunner =>
  (jobs) => {
    applyOverrides(options.set, realRoots());
    return Promise.resolve(jobs.map((job) => runJob(job, options.seed)));
  };
