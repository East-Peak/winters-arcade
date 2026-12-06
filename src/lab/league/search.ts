import { createRng, deriveSeed, type Rng } from '../rng';
import { distance, feasible, grid, toSpecs, type Knob, type KnobValues } from './knobs';
import type { Problem, Verdict } from './problems';
import { leagueTable, type LeagueRow, type RaceQuality } from './quality';

/** A setting to try: the knobs it changes from the shipped game, and its name. */
export interface Candidate {
  /** Its `--set` specs joined by spaces (`shipped` for no change): the same setting, the same key. */
  readonly key: string;
  readonly values: KnobValues;
}

export function candidateOf(values: KnobValues): Candidate {
  const specs = toSpecs(values);
  const sorted = Object.fromEntries(specs.map((s) => [s.slice(0, s.indexOf('=')), 0]));
  for (const path of Object.keys(sorted)) sorted[path] = values[path] as number;
  return { key: specs.length === 0 ? 'shipped' : specs.join(' '), values: sorted };
}

export const SHIPPED: Candidate = candidateOf({});

/** How many knobs a random candidate changes: one (40 %), two (35 %) or three (25 %). */
function howMany(rng: Rng, most: number): number {
  const r = rng.next();
  return Math.min(most, r < 0.4 ? 1 : r < 0.75 ? 2 : 3);
}

/**
 * `n` distinct random candidates (fewer if the knobs run out of settings): each changes one to
 * three knobs to another value on the knob's grid, and is a setting the game can hold.
 */
export function propose(
  rng: Rng,
  knobs: readonly Knob[],
  base: KnobValues,
  n: number,
): Candidate[] {
  const out = new Map<string, Candidate>();
  for (let tries = 0; out.size < n && tries < n * 200; tries++) {
    const values: Record<string, number> = {};
    for (const knob of rng.shuffle(knobs).slice(0, howMany(rng, knobs.length))) {
      const options = grid(knob).filter((v) => v !== base[knob.path]);
      if (options.length > 0) values[knob.path] = options[rng.int(0, options.length - 1)] as number;
    }
    const candidate = candidateOf(values);
    if (candidate.key === SHIPPED.key || out.has(candidate.key)) continue;
    if (!feasible({ ...base, ...values })) continue;
    out.set(candidate.key, candidate);
  }
  return [...out.values()];
}

/** One slice of a search: slice `index` (from 1) of `of`. */
export interface Shard {
  readonly index: number;
  readonly of: number;
}

/** The items dealt to a shard, round-robin: every item rides in exactly one shard of `of`. */
export function shardOf<T>(items: readonly T[], shard?: Shard): T[] {
  return shard ? items.filter((_, i) => i % shard.of === shard.index - 1) : [...items];
}

/** A candidate after `races` races of every cell: its league table and what the problem makes of it. */
export interface Scored {
  readonly candidate: Candidate;
  readonly races: number;
  readonly table: readonly LeagueRow[];
  readonly verdict: Verdict;
}

export interface SearchConfig {
  readonly seed: number;
  readonly knobs: readonly Knob[];
  /** The shipped value of every knob. */
  readonly base: KnobValues;
  /** Random candidates in the first rung. */
  readonly candidates: number;
  /** Races per cell at each rung, rising. */
  readonly rungs: readonly number[];
  /** The share of a rung that rides the next one. */
  readonly keep: number;
  /** How many trimmed candidates to hand back. */
  readonly finalists: number;
  /**
   * Ride only this slice of the proposals (the proposals themselves come from the whole seed, so
   * every shard sees the same list and takes its own part). Halving and trim happen inside it.
   */
  readonly shard?: Shard;
}

/** Rides `races` races of every cell of the problem under a candidate, the same seeds for all. */
export type Evaluate = (candidate: Candidate, races: number) => Promise<RaceQuality[]>;

export interface SearchResult {
  /** The shipped game at the last rung's race count. */
  readonly shipped: Scored;
  readonly rungs: readonly { readonly races: number; readonly scored: readonly Scored[] }[];
  /** Trimmed, distinct, best first. */
  readonly finalists: readonly Scored[];
}

/** Scores a candidate's races against the shipped game's table (its own, for the shipped game). */
export function scoreOf(
  problem: Problem,
  knobs: readonly Knob[],
  base: KnobValues,
  candidate: Candidate,
  races: number,
  mine: readonly RaceQuality[],
  shipped?: readonly LeagueRow[],
): Scored {
  const table = leagueTable(mine);
  const cost = {
    knobs: Object.keys(candidate.values).length,
    distance: distance(knobs, base, candidate.values),
  };
  return { candidate, races, table, verdict: problem.score(table, shipped ?? table, cost) };
}

const byLoss = (a: Scored, b: Scored): number =>
  a.verdict.loss - b.verdict.loss || (a.candidate.key < b.candidate.key ? -1 : 1);

/**
 * Random search with successive halving, then a trim.
 *
 * 1. Propose `candidates` random settings from the seed.
 * 2. Rung by rung, ride every survivor for that rung's races (the shipped game too, on the same
 *    seeds, so each is scored against it like for like), sort by the problem's loss and keep the
 *    best `keep` share.
 * 3. Trim the best of the last rung: put each knob back to its shipped value if the loss is no
 *    worse without it, then walk each remaining knob back toward its shipped value while the loss
 *    is no worse. What is left is the smallest change found that does the job.
 *
 * Deterministic in (config, evaluate): no clock, no unseeded draw.
 */
export async function search(
  config: SearchConfig,
  problem: Problem,
  evaluate: Evaluate,
  log: (line: string) => void = () => {},
): Promise<SearchResult> {
  const { knobs, base } = config;
  const memo = new Map<string, Promise<Scored>>();
  const score = (candidate: Candidate, races: number): Promise<Scored> => {
    const id = `${races}\u001f${candidate.key}`;
    let scored = memo.get(id);
    if (!scored) {
      scored = (async () => {
        const [mine, shipped] = await Promise.all([
          evaluate(candidate, races),
          candidate.key === SHIPPED.key ? null : score(SHIPPED, races),
        ]);
        return scoreOf(problem, knobs, base, candidate, races, mine, shipped?.table);
      })();
      memo.set(id, scored);
    }
    return scored;
  };

  let alive = shardOf(
    propose(createRng(deriveSeed(config.seed, 'propose')), knobs, base, config.candidates),
    config.shard,
  );
  const rungs: { races: number; scored: Scored[] }[] = [];
  for (const [i, races] of config.rungs.entries()) {
    log(`rung ${i + 1} of ${config.rungs.length}: ${alive.length} candidates × ${races} races`);
    const scored = (await Promise.all(alive.map((c) => score(c, races)))).sort(byLoss);
    rungs.push({ races, scored });
    const keep = Math.max(config.finalists, Math.ceil(scored.length * config.keep));
    alive = scored.slice(0, keep).map((s) => s.candidate);
    const best = scored[0];
    if (best) log(`  best: ${best.candidate.key} (loss ${best.verdict.loss.toFixed(3)})`);
  }

  const races = config.rungs[config.rungs.length - 1] as number;
  const last = rungs[rungs.length - 1]?.scored ?? [];
  const finalists = new Map<string, Scored>();
  for (const start of last.slice(0, config.finalists * 2)) {
    if (finalists.size >= config.finalists) break;
    const trimmed = await trim(start, (c) => score(c, races), knobs, base);
    log(`trim: ${start.candidate.key}  →  ${trimmed.candidate.key}`);
    if (trimmed.candidate.key !== SHIPPED.key) finalists.set(trimmed.candidate.key, trimmed);
  }
  return {
    shipped: await score(SHIPPED, races),
    rungs,
    finalists: [...finalists.values()].sort(byLoss),
  };
}

/** Steps on a knob's grid from `value` to the shipped value (signed: positive is up the grid). */
function stepsToBase(knob: Knob, value: number, base: number): number {
  return Math.round((base - value) / knob.step);
}

async function trim(
  start: Scored,
  score: (c: Candidate) => Promise<Scored>,
  knobs: readonly Knob[],
  base: KnobValues,
): Promise<Scored> {
  let best = start;
  const tryValues = async (values: KnobValues): Promise<boolean> => {
    const candidate = candidateOf(values);
    if (candidate.key === SHIPPED.key || !feasible({ ...base, ...values })) return false;
    const trial = await score(candidate);
    if (trial.verdict.loss > best.verdict.loss) return false;
    best = trial;
    return true;
  };

  // Drop every knob the fix does not need. Start over after each drop: one may free another.
  for (let dropped = true; dropped;) {
    dropped = false;
    for (const path of Object.keys(best.candidate.values)) {
      const without = Object.fromEntries(
        Object.entries(best.candidate.values).filter(([p]) => p !== path),
      );
      if (await tryValues(without)) {
        dropped = true;
        break;
      }
    }
  }

  // Walk each knob that is left back toward the shipped value: big strides first, then smaller.
  for (const path of Object.keys(best.candidate.values)) {
    const knob = knobs.find((k) => k.path === path);
    if (!knob) continue;
    const from = (): number =>
      stepsToBase(knob, best.candidate.values[path] as number, base[path] as number);
    for (let stride = Math.max(1, Math.floor(Math.abs(from()) / 2)); stride >= 1;) {
      const left = from();
      const by = Math.min(stride, Math.abs(left) - 1);
      if (by < 1) break;
      const value = Number(
        ((best.candidate.values[path] as number) + Math.sign(left) * by * knob.step).toFixed(6),
      );
      if (!(await tryValues({ ...best.candidate.values, [path]: value }))) {
        stride = Math.floor(by / 2);
      }
    }
  }
  return best;
}
