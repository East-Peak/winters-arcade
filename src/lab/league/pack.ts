import { toSpecs, type Knob, type KnobValues } from './knobs';
import type { Problem } from './problems';
import { renderLeagueTable, rowOf } from './quality';
import type { Scored } from './search';

/** What `npm run balance -- --check` found under a candidate's tuning. */
export interface BalanceCheck {
  readonly races: number;
  /** How many targets are enforced (the frozen list). */
  readonly enforced: number;
  /** Enforced targets that miss, and enforced targets the run could not measure. */
  readonly misses: readonly string[];
  readonly unmeasured: readonly string[];
}

/** One race told under the shipped game and under the proposal, on the same seed. */
export interface StoryPair {
  readonly label: string;
  readonly shipped: readonly string[];
  readonly proposed: readonly string[];
}

export interface PackInput {
  readonly problem: Problem;
  /** This candidate's rank among the finalists, and how many there are. */
  readonly rank: number;
  readonly of: number;
  /** The seed the search rode, and the seed of the holdout races it never saw. */
  readonly seed: number;
  readonly holdoutSeed: number;
  /** "12 riders, 2 laps" or the like; absent for the shipped field and laps. */
  readonly setup?: string;
  readonly knobs: readonly Knob[];
  readonly base: KnobValues;
  readonly search: Scored;
  readonly shippedSearch: Scored;
  readonly holdout: Scored;
  readonly shippedHoldout: Scored;
  /** Null when the balance check was not run. */
  readonly balance: BalanceCheck | null;
  readonly stories: readonly StoryPair[];
}

export interface KnobChange {
  readonly path: string;
  readonly shipped: number;
  readonly proposed: number;
  readonly what: string;
}

/** The candidate as a diff against the shipped game, in the knob list's order. */
export function knobDiff(
  knobs: readonly Knob[],
  base: KnobValues,
  values: KnobValues,
): KnobChange[] {
  return knobs.flatMap((k) => {
    const proposed = values[k.path];
    return proposed === undefined
      ? []
      : [{ path: k.path, shipped: base[k.path] as number, proposed, what: k.what }];
  });
}

const pct = (x: number): string => `${(x * 100).toFixed(0)} %`;

/** How a balance check reads, in one line. */
export function balanceLine(balance: BalanceCheck | null): string {
  if (!balance) return 'Frozen balance targets: not run';
  const bad = [...balance.misses, ...balance.unmeasured.map((id) => `${id} (not measured)`)];
  return bad.length === 0
    ? `Frozen balance targets: ${balance.enforced} of ${balance.enforced} enforced targets hold (${balance.races} races each)`
    : `Frozen balance targets: **breaks frozen targets**: ${bad.join(', ')} (${balance.enforced - bad.length} of ${balance.enforced} hold, ${balance.races} races each)`;
}

/**
 * The evidence pack for one candidate, as markdown: the diff, the before/after numbers on races
 * the search never saw, the frozen targets, a few races told both ways, and what accepting it
 * would take. It is written to be judged by a reviewer and the owner. It decides nothing.
 */
export function renderPack(input: PackInput): string {
  const { problem, holdout, shippedHoldout, search, shippedSearch } = input;
  const set = toSpecs(holdout.candidate.values);
  const flags = set.map((s) => `--set ${s}`).join(' ');
  const solved = holdout.verdict.violations.length === 0;
  const parts = (s: Scored): string =>
    Object.entries(s.verdict.parts)
      .filter(([, v]) => v > 0)
      .map(([name, v]) => `${name} ${v.toFixed(2)}`)
      .join(', ') || 'nothing';

  const moved = problem.cells.flatMap((cell) => {
    const { course } = cell;
    const style = cell.as ?? cell.style;
    const was = rowOf(shippedHoldout.table, course, style);
    const now = rowOf(holdout.table, course, style);
    if (!was || !now) return [];
    return [
      `| ${course} | ${style} | ${pct(was.winRate)} | ${pct(now.winRate)} | ` +
        `${was.meanPlace.toFixed(2)} | ${now.meanPlace.toFixed(2)} | ` +
        `${pct(was.openRate)} | ${pct(now.openRate)} | ` +
        `${was.leadChanges.toFixed(1)} | ${now.leadChanges.toFixed(1)} | ` +
        `${was.decidedAt.toFixed(0)} | ${now.decidedAt.toFixed(0)} |`,
    ];
  });

  const lines = [
    `# League proposal ${input.rank} of ${input.of}: ${problem.id}`,
    '',
    `**The problem.** ${problem.title}.`,
    '',
    '## What the numbers say',
    '',
    `- Reads as solved on the holdout races: **${solved ? 'yes' : 'no'}**`,
    ...holdout.verdict.violations.map((v) => `  - still wrong: ${v}`),
    `- ${balanceLine(input.balance)}`,
    `- Nothing has been applied. This is a proposal: the game's numbers are as they were.`,
    '',
    '## The change',
    '',
    '| knob | shipped | proposed | what it does |',
    '| --- | --- | --- | --- |',
    ...knobDiff(input.knobs, input.base, holdout.candidate.values).map(
      (c) => `| \`${c.path}\` | ${c.shipped} | ${c.proposed} | ${c.what} |`,
    ),
    '',
    `Reproduce: \`npm run league -- measure ${flags}\` (and \`npm run styles -- ${flags}\`).`,
    '',
    '## Before and after',
    '',
    `Holdout: ${holdout.races} races per row, seed ${input.holdoutSeed}` +
      (input.setup ? `, ${input.setup}` : '') +
      '. The search never rode these races, so they are not flattered by having been picked on.',
    '',
    '| course | style | win % was | now | place was | now | open % was | now | leads was | now | decided m was | now |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...moved,
    '',
    'Shipped:',
    '',
    '```',
    renderLeagueTable(shippedHoldout.table),
    '```',
    '',
    'Proposed:',
    '',
    '```',
    renderLeagueTable(holdout.table),
    '```',
    '',
    '## What the search saw',
    '',
    `The search chose this candidate on ${search.races} races per row of seed ${input.seed}: ` +
      `loss ${shippedSearch.verdict.loss.toFixed(3)} → ${search.verdict.loss.toFixed(3)} ` +
      `(${parts(search)}). On the holdout: ` +
      `loss ${shippedHoldout.verdict.loss.toFixed(3)} → ${holdout.verdict.loss.toFixed(3)} (${parts(holdout)}). ` +
      'A candidate that looks much worse on the holdout than in the search was a lucky pick.',
    '',
    '## Races, told both ways',
    '',
    'Each race is the same seed ridden twice: under the shipped game, then under the proposal.',
    '',
    ...input.stories.flatMap((story) => [
      `### ${story.label}`,
      '',
      'Shipped:',
      '',
      '```',
      ...story.shipped,
      '```',
      '',
      'Proposed:',
      '',
      '```',
      ...story.proposed,
      '```',
      '',
    ]),
    '## If it is accepted',
    '',
    '1. Change the numbers in the table above where they live (`src/sim/tuning.ts`, `src/game/config.ts`), with the test that states the new behavior first.',
    `2. \`npm run balance -- --check\` must pass, and \`npm run styles\` should show what this pack shows.`,
    '3. If this fixes a property pinned with `it.fails` (the slice attacker in `src/lab/styles.test.ts`), that marker comes off.',
    '4. Any racing change moves the golden races: re-pin them (`npm run golden:repin`) and say so in the commit.',
    '',
  ];
  return lines.join('\n');
}
