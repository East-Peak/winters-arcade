import { problemById } from './problems';
import { rowOf, type LeagueRow } from './quality';

/** The parts of a shard's `proposal.json` the merge reads. */
export interface ProposalFile {
  readonly problem: string;
  readonly seed: number;
  readonly holdoutSeed: number;
  readonly setup: { readonly field: number | null; readonly laps: number | null };
  readonly config: {
    readonly candidates: number;
    readonly rungs: readonly number[];
    readonly keep: number;
    readonly finalists: number;
    readonly holdoutRaces: number;
    readonly balanceRaces: number;
    readonly shard: { readonly index: number; readonly of: number } | null;
  };
  readonly shipped: { readonly holdout: { readonly loss: number } };
  readonly finalists: readonly {
    readonly rank: number;
    readonly set: readonly string[];
    readonly holdout: {
      readonly loss: number;
      readonly violations: readonly string[];
      readonly table: readonly Pick<LeagueRow, 'course' | 'style' | 'winRate' | 'share' | 'off'>[];
    };
    readonly balance: {
      readonly races: number;
      readonly enforced: number;
      readonly misses: readonly string[];
      readonly unmeasured: readonly string[];
    } | null;
  }[];
}

export interface MergedFinalist {
  readonly set: readonly string[];
  readonly loss: number;
  readonly solved: boolean;
  readonly breaksFrozen: boolean;
  /** The evidence pack the finalist came from. */
  readonly pack: string;
  readonly detail: string;
}

export interface Merged {
  readonly ranked: readonly MergedFinalist[];
  /** Shards (from 1) of the search that were not handed in. */
  readonly missing: readonly number[];
  readonly text: string;
}

/** Every setting two shards must share for their holdout scores to be comparable. */
const SAME = ['problem', 'seed', 'holdoutSeed'] as const;
const SAME_CONFIG = [
  'candidates',
  'rungs',
  'keep',
  'finalists',
  'holdoutRaces',
  'balanceRaces',
] as const;

const differs = (a: unknown, b: unknown): boolean => JSON.stringify(a) !== JSON.stringify(b);

/**
 * Ranks the finalists of every shard of one search together. Shards of one search share the seed,
 * the holdout seed and the shipped game's holdout races, so a finalist's holdout loss in one
 * shard is comparable with any other's. Throws on shards that did not ride the same search.
 */
export function mergeShards(shards: readonly { dir: string; proposal: ProposalFile }[]): Merged {
  const first = shards[0];
  if (!first) throw new Error('nothing to merge');
  const of = first.proposal.config.shard?.of;
  const seen = new Set<number>();
  for (const { dir, proposal } of shards) {
    const shard = proposal.config.shard;
    if (!shard) throw new Error(`${dir}: not a shard (it was run without --shard)`);
    if (shard.of !== of) throw new Error(`${dir}: shard count ${shard.of}, others ${of}`);
    if (seen.has(shard.index)) throw new Error(`shard ${shard.index} of ${of} handed in twice`);
    seen.add(shard.index);
    for (const key of SAME) {
      if (differs(proposal[key], first.proposal[key])) throw new Error(`${dir}: different ${key}`);
    }
    if (differs(proposal.setup, first.proposal.setup)) throw new Error(`${dir}: different setup`);
    for (const key of SAME_CONFIG) {
      if (differs(proposal.config[key], first.proposal.config[key])) {
        throw new Error(`${dir}: different ${key}`);
      }
    }
  }
  const total = of as number;
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter((i) => !seen.has(i));
  const { target } = problemById(first.proposal.problem);

  const best = new Map<string, MergedFinalist>();
  for (const { dir, proposal } of shards) {
    for (const f of proposal.finalists) {
      const row = rowOf(f.holdout.table as LeagueRow[], target.course, target.style);
      const entry: MergedFinalist = {
        set: f.set,
        loss: f.holdout.loss,
        solved: f.holdout.violations.length === 0,
        breaksFrozen:
          f.balance !== null && f.balance.misses.length + f.balance.unmeasured.length > 0,
        pack: `${dir}/candidate-${f.rank}.md`,
        detail: row
          ? `${target.style} off ${(row.off * 100).toFixed(0)} %, share ${row.share.toFixed(2)}`
          : '',
      };
      const key = f.set.join(' ');
      const held = best.get(key);
      if (!held || entry.loss < held.loss) best.set(key, entry);
    }
  }
  const ranked = [...best.values()].sort(
    (a, b) =>
      Number(a.breaksFrozen) - Number(b.breaksFrozen) ||
      a.loss - b.loss ||
      (a.set.join(' ') < b.set.join(' ') ? -1 : 1),
  );

  const lines = [
    `# League merge: ${first.proposal.problem}, seed ${first.proposal.seed}`,
    '',
    `${seen.size} of ${total} shards, ${ranked.length} finalists ranked together on holdout seed ` +
      `${first.proposal.holdoutSeed} (the shipped game scores ${first.proposal.shipped.holdout.loss.toFixed(3)} there).`,
    ...missing.map((i) => `Shard ${i} of ${total} is missing: its candidates were never ridden.`),
    '',
    '| rank | change | holdout loss | solved | frozen targets | result | pack |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...ranked.map(
      (r, i) =>
        `| ${i + 1} | \`${r.set.join(' ')}\` | ${r.loss.toFixed(3)} | ${r.solved ? 'yes' : 'no'} | ` +
        `${r.breaksFrozen ? 'breaks' : 'hold or not run'} | ${r.detail} | ${r.pack} |`,
    ),
  ];
  return { ranked, missing, text: `${lines.join('\n')}\n` };
}
