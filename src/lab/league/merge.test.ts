import { describe, expect, it } from 'vitest';
import { mergeShards, type ProposalFile } from './merge';

const config = (index: number, of = 3): ProposalFile['config'] => ({
  candidates: 48,
  rungs: [16, 48],
  keep: 1 / 3,
  finalists: 2,
  holdoutRaces: 100,
  balanceRaces: 0,
  shard: { index, of },
});
const row = (off: number, share: number) => ({
  course: 'winters' as const,
  style: 'honest',
  winRate: share / 12,
  share,
  off,
});
const finalist = (
  rank: number,
  set: string,
  loss: number,
  over: Partial<ProposalFile['finalists'][number]> = {},
): ProposalFile['finalists'][number] => ({
  rank,
  set: set.split(' '),
  holdout: { loss, violations: loss > 1 ? ['x'] : [], table: [row(0.2, 1.3)] },
  balance: null,
  ...over,
});
const proposal = (
  index: number,
  finalists: ProposalFile['finalists'],
  over: Partial<ProposalFile> = {},
): ProposalFile => ({
  problem: 'winters-pack12',
  seed: 1,
  holdoutSeed: 99,
  setup: { field: 12, laps: 1 },
  config: config(index),
  shipped: { holdout: { loss: 3 } },
  finalists,
  ...over,
});

describe('combining the shards of a search', () => {
  const a = proposal(1, [finalist(1, 'GAME.chase.bonus=1.2', 0.4), finalist(2, 'GAME.a=1', 2)]);
  const b = proposal(2, [finalist(1, 'GAME.block.floor=0.9', 0.1)]);
  const c = proposal(3, [finalist(1, 'GAME.hesitate.share=1.02', 0.3)]);
  const dirs = (...ps: ProposalFile[]) =>
    ps.map((proposal, i) => ({ dir: `out/shard${i + 1}`, proposal }));

  it('ranks every shard’s finalists together by holdout loss, and says where each pack is', () => {
    const merged = mergeShards(dirs(a, b, c));
    expect(merged.ranked.map((r) => r.set.join(' '))).toEqual([
      'GAME.block.floor=0.9',
      'GAME.hesitate.share=1.02',
      'GAME.chase.bonus=1.2',
      'GAME.a=1',
    ]);
    expect(merged.ranked[0]?.pack).toBe('out/shard2/candidate-1.md');
    expect(merged.missing).toEqual([]);
    expect(merged.text).toMatch(/GAME\.block\.floor=0\.9/);
    expect(merged.text).toMatch(/out\/shard2\/candidate-1\.md/);
    expect(merged.text).toMatch(/off 20 %.*share 1\.30/);
  });

  it('puts finalists that break the frozen balance targets after those that hold them', () => {
    const broken = proposal(2, [
      finalist(1, 'GAME.block.floor=0.9', 0.1, {
        balance: { races: 500, enforced: 9, misses: ['t1'], unmeasured: [] },
      }),
    ]);
    expect(mergeShards(dirs(a, broken, c)).ranked.at(-1)?.set).toEqual(['GAME.block.floor=0.9']);
  });

  it('keeps the better of one setting found by two shards', () => {
    const dup = proposal(2, [finalist(1, 'GAME.chase.bonus=1.2', 0.2)]);
    const merged = mergeShards(dirs(a, dup, c));
    const hits = merged.ranked.filter((r) => r.set.join(' ') === 'GAME.chase.bonus=1.2');
    expect(hits.map((h) => h.loss)).toEqual([0.2]);
  });

  it('names the shards that are missing, and still ranks the rest', () => {
    const merged = mergeShards(dirs(a, c));
    expect(merged.missing).toEqual([2]);
    expect(merged.text).toMatch(/Shard 2 of 3 is missing/);
  });

  it('refuses shards that did not ride the same search', () => {
    expect(() => mergeShards(dirs(a, proposal(2, [], { seed: 2 })))).toThrow(/seed/);
    expect(() => mergeShards(dirs(a, proposal(2, [], { holdoutSeed: 5 })))).toThrow(/holdoutSeed/);
    expect(() => mergeShards(dirs(a, proposal(2, [], { problem: 'slice-attacker' })))).toThrow(
      /problem/,
    );
    expect(() =>
      mergeShards(dirs(a, proposal(2, [], { config: { ...config(2), rungs: [8, 24] } }))),
    ).toThrow(/rungs/);
    expect(() => mergeShards(dirs(a, proposal(2, [], { config: config(2, 4) })))).toThrow(/shard/);
    expect(() => mergeShards(dirs(a, a))).toThrow(/twice/);
    expect(() => mergeShards([])).toThrow(/nothing to merge/);
  });

  it('refuses a run that was not sharded', () => {
    const whole = proposal(1, [], { config: { ...config(1), shard: null } });
    expect(() => mergeShards(dirs(whole))).toThrow(/not a shard/);
  });
});
