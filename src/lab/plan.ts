import type { CourseId } from '../track/course';
import type { LabOptions } from './cli';
import { PERSONAS, type PersonaId } from './personas';
import type { StyleId } from './styles';
import { playRace, type RaceRecord } from './play';
import { deriveSeed } from './rng';
import { SCENARIOS, scenarioById } from './scenarios';

/** The races the targets table reads: every persona, and these scenarios. */
export const TARGET_SCENARIOS: readonly string[] = [
  'drop-4-summit',
  'drop-8-500',
  'drop-2-kite',
  'bust',
  'bale',
  'ablate-draft',
  'ablate-push',
  'ablate-boost',
  'ablate-cups',
  'ablate-cut',
];

export interface Selection {
  readonly personas: PersonaId[];
  readonly scenarios: string[];
}

/** What a run covers: `--only` picks the family, `--persona` narrows the personas. */
export function selection(options: LabOptions): Selection {
  const wanted = options.personas ?? [...PERSONAS];
  const all = SCENARIOS.map((s) => s.id);
  if (options.scenarios !== null) {
    return { personas: options.personas ?? [], scenarios: [...options.scenarios] };
  }
  switch (options.only) {
    case 'personas':
      return { personas: wanted, scenarios: [] };
    case 'scenarios':
      return { personas: [], scenarios: all };
    case 'targets':
      return { personas: wanted, scenarios: [...TARGET_SCENARIOS] };
    default:
      return { personas: wanted, scenarios: all };
  }
}

/** A run of races `from` (inclusive) to `to` (exclusive) of one persona or scenario. */
export interface Job {
  readonly course: CourseId;
  readonly persona: PersonaId | StyleId;
  readonly scenario?: string;
  readonly from: number;
  readonly to: number;
  /** Riders in the race, the player included; the shipped field when absent. */
  readonly field?: number;
}

export const DEFAULT_CHUNK = 20;

/** The seed of race `index`: the master seed and the index, nothing else. */
export function raceSeed(master: number, index: number): number {
  return deriveSeed(master, 'race', index);
}

export function planJobs(
  options: LabOptions,
  chunk: number = DEFAULT_CHUNK,
  sel: Selection = selection(options),
): Job[] {
  const targets: { persona: PersonaId; scenario?: string }[] = sel.personas.map((persona) => ({
    persona,
  }));
  if (sel.scenarios.length > 0 && !sel.personas.includes('competent')) {
    // The undisturbed competent races every scenario is paired with.
    targets.push({ persona: 'competent' });
  }
  for (const scenario of sel.scenarios) targets.push({ persona: 'competent', scenario });
  return targets.flatMap((t) => {
    const jobs: Job[] = [];
    for (let from = 0; from < options.races; from += chunk) {
      const to = Math.min(options.races, from + chunk);
      const field = options.field === null ? {} : { field: options.field };
      jobs.push(
        t.scenario
          ? { ...t, scenario: t.scenario, course: options.course, from, to, ...field }
          : { persona: t.persona, course: options.course, from, to, ...field },
      );
    }
    return jobs;
  });
}

/** Plays one job. Pure in (job, master seed): which thread runs it makes no difference. */
export function runJob(job: Job, masterSeed: number): RaceRecord[] {
  const scenario = job.scenario ? scenarioById(job.scenario) : null;
  const out: RaceRecord[] = [];
  for (let i = job.from; i < job.to; i++) {
    const seed = raceSeed(masterSeed, i);
    const options = scenario ? scenario.options(seed) : { seed, persona: job.persona };
    out.push(playRace({ ...options, course: job.course, ...(job.field && { field: job.field }) }));
  }
  return out;
}

export interface LabResults {
  personas: Partial<Record<PersonaId | StyleId, RaceRecord[]>>;
  scenarios: Record<string, RaceRecord[]>;
  /** The undisturbed competent races the scenarios are paired with. */
  baseline: RaceRecord[];
}

/** Puts job results back together in race order, whatever order or thread they arrived from. */
export function assemble(
  _options: LabOptions,
  sel: Selection,
  results: readonly (readonly RaceRecord[])[],
  jobs: readonly Job[],
): LabResults {
  const out: LabResults = { personas: {}, scenarios: {}, baseline: [] };
  jobs.forEach((job, i) => {
    const records = results[i] ?? [];
    const bucket = job.scenario
      ? (out.scenarios[job.scenario] ??= [])
      : job.persona === 'competent' && !sel.personas.includes('competent')
        ? out.baseline
        : (out.personas[job.persona] ??= []);
    bucket.push(...records);
  });
  if (out.personas.competent) out.baseline = out.personas.competent;
  return out;
}
