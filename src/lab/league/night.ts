import type { CourseId } from '../../track/course';
import type { PersonaId } from '../personas';
import { deriveSeed } from '../rng';
import type { StyleId } from '../styles';
import { KNOBS, toSpecs, type Knob, type KnobValues } from './knobs';
import { narrate } from './narrative';
import { balanceLine, renderPack, type BalanceCheck, type StoryPair } from './pack';
import { problemById, type Cell, type Problem } from './problems';
import { leagueTable, renderLeagueTable, rowOf, type LeagueRow, type RaceQuality } from './quality';
import type { LeagueJob, Setup, ToldRace } from './run';
import {
  SHIPPED,
  scoreOf,
  search,
  type Candidate,
  type Evaluate,
  type Scored,
  type Shard,
} from './search';

/** Races per job: small enough to share the threads evenly, large enough to be worth a message. */
export const CHUNK = 8;

/** What a run needs from outside: threads to ride on, and somewhere to say what it is doing. */
export interface NightDeps {
  /** The shipped value of every knob (read from the game in the thread that starts the run). */
  readonly base: KnobValues;
  /** Rides the jobs (on any number of threads) and returns each one's races, in job order. */
  ride(jobs: readonly LeagueJob[]): Promise<RaceQuality[][]>;
  /** Rides race `index` of a job again and keeps its trace. */
  tell(job: LeagueJob, index: number): Promise<ToldRace>;
  /** The frozen balance targets under a tuning: `npm run balance -- --check --set …`. */
  balance(set: readonly string[], races: number): Promise<BalanceCheck>;
  log(line: string): void;
}

export interface MeasureOptions extends Omit<Setup, 'course'> {
  readonly courses: readonly CourseId[];
  readonly styles: readonly (PersonaId | StyleId)[];
  readonly races: number;
  readonly seed: number;
  readonly set: readonly string[];
  /** Ride these rows instead of every style on every course (a problem's rows, variants included). */
  readonly cells?: readonly Cell[];
}

export interface MeasureRun {
  readonly races: readonly RaceQuality[];
  readonly table: readonly LeagueRow[];
  readonly text: string;
}

/** "12 riders, 2 laps", or the empty string for the shipped field and the course's own laps. */
export function setupText(setup: Omit<Setup, 'course'>): string {
  return [
    ...(setup.field === undefined ? [] : [`${setup.field} riders`]),
    ...(setup.laps === undefined ? [] : [`${setup.laps} laps`]),
  ].join(', ');
}

function chunked(
  cell: Cell | { course: CourseId; style: PersonaId | StyleId },
  races: number,
  rest: Omit<LeagueJob, 'course' | 'style' | 'from' | 'to' | 'as' | 'policy'>,
): LeagueJob[] {
  const jobs: LeagueJob[] = [];
  for (let from = 0; from < races; from += CHUNK) {
    jobs.push({ ...cell, ...rest, from, to: Math.min(races, from + CHUNK) });
  }
  return jobs;
}

const sizes = (setup: Omit<Setup, 'course'>): Omit<Setup, 'course'> => ({
  ...(setup.field !== undefined && { field: setup.field }),
  ...(setup.laps !== undefined && { laps: setup.laps }),
});

/** MEASURE: every style on every course, scored for quality. */
export async function measure(options: MeasureOptions, deps: NightDeps): Promise<MeasureRun> {
  const rest = { seed: options.seed, set: options.set, ...sizes(options) };
  const cells: readonly (Cell | { course: CourseId; style: PersonaId | StyleId })[] =
    options.cells ??
    options.courses.flatMap((course) => options.styles.map((style) => ({ course, style })));
  const jobs = cells.flatMap((cell) => chunked(cell, options.races, rest));
  const races = (await deps.ride(jobs)).flat();
  const table = leagueTable(races);
  const setup = setupText(options);
  const head =
    `${options.races} races per style per course, seed ${options.seed}` +
    (setup ? `, ${setup}` : ', the shipped field') +
    (options.set.length > 0 ? `, with ${options.set.join(' ')}` : '');
  return { races, table, text: `${head}\n\n${renderLeagueTable(table)}\n` };
}

export interface NightOptions extends Omit<Setup, 'course'> {
  readonly problem: string;
  readonly seed: number;
  /** The knobs to search; the league's own list when absent. */
  readonly knobs?: readonly Knob[];
  readonly candidates: number;
  readonly rungs: readonly number[];
  readonly keep: number;
  readonly finalists: number;
  /** Ride only this slice of the candidates (see `shardOf`); the holdout and balance checks are its finalists' own. */
  readonly shard?: Shard;
  /** Races per cell on the holdout seed, for the shipped game and each finalist. */
  readonly holdoutRaces: number;
  /** Races for the frozen balance check of each finalist; 0 skips it. */
  readonly balanceRaces: number;
  /** A tuning every race of the run rides under (the shipped game's too): the ground a search stands on. */
  readonly fixed?: readonly string[];
}

export interface Finalist {
  readonly set: readonly string[];
  readonly values: KnobValues;
  readonly search: Scored;
  readonly holdout: Scored;
  readonly balance: BalanceCheck | null;
}

export interface NightRun {
  /** File name → contents, for the output folder. Nothing else is written, and nothing applied. */
  readonly files: Readonly<Record<string, string>>;
  /** Best first: those that hold the frozen targets before those that break them. */
  readonly finalists: readonly Finalist[];
}

/** Rides a candidate's races for every cell of the problem; each chunk is ridden once however often it is asked for. */
function evaluator(
  problem: Problem,
  seed: number,
  setup: Omit<Setup, 'course'>,
  fixed: readonly string[],
  deps: NightDeps,
): Evaluate {
  const ridden = new Map<string, Promise<RaceQuality[]>>();
  return async (candidate, races) => {
    const set = [...fixed, ...toSpecs(candidate.values)];
    const chunks = problem.cells.flatMap((cell) =>
      chunked(cell, races, { seed, set, ...sizes(setup) }),
    );
    const results = chunks.map((job) => {
      const id = [candidate.key, job.course, job.as ?? job.style, job.from, job.to].join('\u001f');
      let result = ridden.get(id);
      if (!result) {
        result = deps.ride([job]).then((r) => r[0] as RaceQuality[]);
        ridden.set(id, result);
      }
      return result;
    });
    return (await Promise.all(results)).flat();
  };
}

const breaks = (f: Finalist): boolean =>
  f.balance !== null && f.balance.misses.length + f.balance.unmeasured.length > 0;

const json = (value: unknown): string => `${JSON.stringify(value, null, 1)}\n`;
const verdictJson = (s: Scored) => ({
  races: s.races,
  loss: s.verdict.loss,
  parts: s.verdict.parts,
  violations: s.verdict.violations,
  table: s.table,
});

/**
 * SEARCH and JUDGE: one whole run for one problem. Searches on `seed`, re-rides the shipped game
 * and the finalists on a holdout seed the search never saw, checks the frozen balance targets
 * under each finalist, tells a few races both ways, and returns the proposal as files. It applies
 * nothing and calls nobody: the files are for a reviewer and the owner to judge.
 */
export async function night(options: NightOptions, deps: NightDeps): Promise<NightRun> {
  const problem = problemById(options.problem);
  const knobs = options.knobs ?? KNOBS;
  const { base } = deps;
  const fixed = options.fixed ?? [];
  const setup = [setupText(options), ...(fixed.length > 0 ? [`under ${fixed.join(' ')}`] : [])]
    .filter((part) => part !== '')
    .join(', ');

  const found = await search(
    {
      seed: options.seed,
      knobs,
      base,
      candidates: options.candidates,
      rungs: options.rungs,
      keep: options.keep,
      finalists: options.finalists,
      ...(options.shard && { shard: options.shard }),
    },
    problem,
    evaluator(problem, options.seed, options, fixed, deps),
    deps.log,
  );

  const holdoutSeed = deriveSeed(options.seed, 'holdout');
  const fresh = evaluator(problem, holdoutSeed, options, fixed, deps);
  deps.log(
    `holdout: the shipped game and ${found.finalists.length} finalists × ${options.holdoutRaces} races, seed ${holdoutSeed}`,
  );
  const hold = async (candidate: Candidate, shipped?: Scored) => {
    const races = await fresh(candidate, options.holdoutRaces);
    const scored = scoreOf(
      problem,
      knobs,
      base,
      candidate,
      options.holdoutRaces,
      races,
      shipped?.table,
    );
    return { races, scored };
  };
  const shippedHoldout = (await hold(SHIPPED)).scored;

  const judged = await Promise.all(
    found.finalists.map(async (scored) => {
      const set = toSpecs(scored.candidate.values);
      const [held, balance] = await Promise.all([
        hold(scored.candidate, shippedHoldout),
        options.balanceRaces > 0 ? deps.balance([...fixed, ...set], options.balanceRaces) : null,
      ]);
      const finalist: Finalist = {
        set,
        values: scored.candidate.values,
        search: scored,
        holdout: held.scored,
        balance,
      };
      return { finalist, races: held.races };
    }),
  );
  judged.sort(
    (a, b) =>
      Number(breaks(a.finalist)) - Number(breaks(b.finalist)) ||
      a.finalist.holdout.verdict.loss - b.finalist.holdout.verdict.loss ||
      (a.finalist.set.join(' ') < b.finalist.set.join(' ') ? -1 : 1),
  );
  const finalists = judged.map((j) => j.finalist);

  const files: Record<string, string> = {};
  for (const [i, { finalist, races }] of judged.entries()) {
    deps.log(`pack ${i + 1}: ${finalist.set.join(' ')}`);
    const stories: StoryPair[] = [];
    for (const story of problem.stories(races)) {
      const cell = races.filter(
        (r) => r.course === story.race.course && r.style === story.race.style,
      );
      const index = cell.indexOf(story.race);
      const variant = problem.cells.find(
        (c) => c.course === story.race.course && (c.as ?? c.style) === story.race.style,
      );
      const job = (set: readonly string[]): LeagueJob => ({
        course: story.race.course,
        style: variant?.style ?? (story.race.style as StyleId | PersonaId),
        ...(variant?.as !== undefined && { as: variant.as, policy: variant.policy ?? [] }),
        from: index,
        to: index + 1,
        seed: holdoutSeed,
        set: [...fixed, ...set],
        ...sizes(options),
      });
      const [shipped, proposed] = await Promise.all([
        deps.tell(job([]), index),
        deps.tell(job(finalist.set), index),
      ]);
      stories.push({ label: story.label, shipped: narrate(shipped), proposed: narrate(proposed) });
    }
    files[`candidate-${i + 1}.md`] = renderPack({
      problem,
      rank: i + 1,
      of: judged.length,
      seed: options.seed,
      holdoutSeed,
      ...(setup && { setup }),
      knobs,
      base,
      search: finalist.search,
      shippedSearch: found.shipped,
      holdout: finalist.holdout,
      shippedHoldout,
      balance: finalist.balance,
      stories,
    });
  }

  const config = {
    candidates: options.candidates,
    rungs: options.rungs,
    keep: options.keep,
    finalists: options.finalists,
    holdoutRaces: options.holdoutRaces,
    balanceRaces: options.balanceRaces,
    shard: options.shard ?? null,
  };
  files['proposal.json'] = json({
    problem: problem.id,
    title: problem.title,
    applied: false,
    seed: options.seed,
    holdoutSeed,
    setup: { field: options.field ?? null, laps: options.laps ?? null },
    config,
    knobs: knobs.map((k) => ({ ...k, shipped: base[k.path] })),
    shipped: { search: verdictJson(found.shipped), holdout: verdictJson(shippedHoldout) },
    finalists: finalists.map((f, i) => ({
      rank: i + 1,
      set: f.set,
      values: f.values,
      search: verdictJson(f.search),
      holdout: verdictJson(f.holdout),
      balance: f.balance,
    })),
  });
  files['search.json'] = json({
    problem: problem.id,
    seed: options.seed,
    config,
    rungs: found.rungs.map((rung) => ({
      races: rung.races,
      candidates: rung.scored.length,
      best: rung.scored.slice(0, 25).map((s) => ({
        set: s.candidate.key,
        loss: Number(s.verdict.loss.toFixed(4)),
        violations: s.verdict.violations.length,
      })),
    })),
  });
  files['README.md'] = index(problem, options, setup, holdoutSeed, shippedHoldout, finalists);
  return { files, finalists };
}

function index(
  problem: Problem,
  options: NightOptions,
  setup: string,
  holdoutSeed: number,
  shipped: Scored,
  finalists: readonly Finalist[],
): string {
  const pct = (x: number | undefined): string =>
    x === undefined ? '-' : `${(x * 100).toFixed(0)} %`;
  const { target } = problem;
  const win = (s: Scored): string => pct(rowOf(s.table, target.course, target.style)?.winRate);
  const lines = [
    `# League run: ${problem.id}`,
    '',
    `**The problem.** ${problem.title}.`,
    '',
    `Seed ${options.seed}; ${setup || 'the shipped field and laps'}; ${options.candidates} random candidates, ` +
      `rungs of ${options.rungs.join(', ')} races per row (the best ${(options.keep * 100).toFixed(0)} % ride on), ` +
      `then ${options.holdoutRaces} holdout races per row on seed ${holdoutSeed}.`,
    '',
    'Nothing has been applied. Each candidate file is an evidence pack to accept or reject.',
    '',
  ];
  if (finalists.length === 0) {
    lines.push(
      'No candidate came out of the search. Widen the knob ranges or ride more candidates.',
    );
    return `${lines.join('\n')}\n`;
  }
  lines.push(
    `| rank | pack | change | ${target.style} win % on ${target.course} (shipped ${win(shipped)}) | solved on holdout | frozen targets |`,
    '| --- | --- | --- | --- | --- | --- |',
    ...finalists.map((f, i) => {
      const frozen = !f.balance
        ? 'not run'
        : breaks(f)
          ? `breaks frozen targets: ${[...f.balance.misses, ...f.balance.unmeasured].join(', ')}`
          : `all ${f.balance.enforced} hold`;
      const solved = f.holdout.verdict.violations.length === 0 ? 'yes' : 'no';
      return `| ${i + 1} | candidate-${i + 1}.md | \`${f.set.join(' ')}\` | ${win(f.holdout)} | ${solved} | ${frozen} |`;
    }),
    '',
    'Read a pack top to bottom: what the numbers say, the change, before and after on races the',
    'search never saw, then the same races told under the shipped game and under the proposal.',
    '`proposal.json` holds the same numbers as data; `search.json` is the search’s own leaderboard.',
    '',
    ...finalists.map((f, i) => `- candidate-${i + 1}: ${balanceLine(f.balance)}`),
  );
  return `${lines.join('\n')}\n`;
}
