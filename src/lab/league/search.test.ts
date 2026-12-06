import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import { feasible, grid, type Knob, type KnobValues } from './knobs';
import { problemById } from './problems';
import type { RaceQuality } from './quality';
import { candidateOf, propose, search, shardOf, type Candidate, type SearchConfig } from './search';

const knob = (path: string, lo: number, hi: number, step: number): Knob => ({
  path,
  lo,
  hi,
  step,
  what: '',
});
const KNOBS = [
  knob('fix', 0, 1, 0.1),
  knob('noise', 0, 10, 1),
  knob('harm', 0, 1, 0.25),
  knob('GAME.chase.from', 0.4, 1.2, 0.1),
  knob('GAME.chase.full', 1, 2.2, 0.1),
];
const BASE: KnobValues = {
  fix: 1,
  noise: 5,
  harm: 0,
  'GAME.chase.from': 0.8,
  'GAME.chase.full': 1.4,
};

describe('a candidate', () => {
  it('is named by what it changes, the same however it was built', () => {
    expect(candidateOf({ noise: 3, fix: 0.5 }).key).toBe('fix=0.5 noise=3');
    expect(candidateOf({ fix: 0.5, noise: 3 })).toEqual(candidateOf({ noise: 3, fix: 0.5 }));
    expect(candidateOf({}).key).toBe('shipped');
  });
});

describe('proposing candidates', () => {
  const some = (seed: number, n = 40): Candidate[] => propose(createRng(seed), KNOBS, BASE, n);

  it('gives the same list for the same seed, and another for another', () => {
    expect(some(3)).toEqual(some(3));
    expect(some(3).map((c) => c.key)).not.toEqual(some(4).map((c) => c.key));
  });

  it('changes one to three knobs, each to a value on its grid, never to the shipped one', () => {
    const list = some(5);
    expect(list).toHaveLength(40);
    expect(new Set(list.map((c) => c.key)).size).toBe(40);
    const sizes = new Set<number>();
    for (const c of list) {
      const paths = Object.keys(c.values);
      sizes.add(paths.length);
      for (const path of paths) {
        const k = KNOBS.find((x) => x.path === path) as Knob;
        expect(grid(k)).toContain(c.values[path]);
        expect(c.values[path]).not.toBe(BASE[path]);
      }
    }
    expect([...sizes].sort()).toEqual([1, 2, 3]);
  });

  it('never proposes a setting the game cannot hold', () => {
    for (const c of some(9, 120)) expect(feasible({ ...BASE, ...c.values }), c.key).toBe(true);
  });

  it('stops when the knobs have no more settings to give', () => {
    const one = [knob('fix', 0, 1, 0.5)];
    expect(propose(createRng(1), one, { fix: 1 }, 50).map((c) => c.key)).toEqual(
      expect.arrayContaining(['fix=0', 'fix=0.5']),
    );
    expect(propose(createRng(1), one, { fix: 1 }, 50)).toHaveLength(2);
  });
});

/**
 * A stand-in game: the attacker wins `fix` of its slice races (shipped: all of them); `harm`
 * takes the honest rider's wins away; `noise` does nothing at all.
 */
function fakeGame(calls: { key: string; races: number }[] = []) {
  const race = (course: string, style: string, i: number, won: boolean): RaceQuality => ({
    course: course as RaceQuality['course'],
    style,
    seed: i,
    field: 6,
    place: won ? 1 : 3,
    dq: false,
    busts: 0,
    leadChanges: 5,
    contenders: 3,
    decidedAt: 300,
    winMargin: 0.5,
    podiumGap: 1,
    bunch: 0.7,
    solo: 0.2,
    off: 0.1,
  });
  return (c: Candidate, races: number): Promise<RaceQuality[]> => {
    calls.push({ key: c.key, races });
    const v = { ...BASE, ...c.values } as Record<string, number>;
    const wins = (share: number, i: number): boolean => i < Math.round(share * races);
    const out: RaceQuality[] = [];
    for (let i = 0; i < races; i++) {
      out.push(race('slice', 'attacker', i, wins(v.fix as number, i)));
      out.push(race('slice', 'honest', i, wins(0.5 * (1 - (v.harm as number)), i)));
      out.push(race('slice', 'wheel-sucker', i, wins(0.1, i)));
    }
    return Promise.resolve(out);
  };
}

const config = (over: Partial<SearchConfig> = {}): SearchConfig => ({
  seed: 7,
  knobs: KNOBS,
  base: BASE,
  candidates: 60,
  rungs: [10, 20, 40],
  keep: 1 / 3,
  finalists: 3,
  ...over,
});
const problem = problemById('slice-attacker');

describe('the search', () => {
  it('finds a setting that solves the problem', async () => {
    const result = await search(config(), problem, fakeGame());
    const best = result.finalists[0]!;
    expect(best.verdict.violations).toEqual([]);
    expect(best.verdict.loss).toBeLessThan(result.shipped.verdict.loss);
    expect(result.shipped.verdict.violations.length).toBeGreaterThan(0);
  });

  it('hands back the smallest change that does it: no knob that does nothing, no step further than needed', async () => {
    const result = await search(config(), problem, fakeGame());
    const best = result.finalists[0]!;
    // 0.3 is the largest `fix` under the 35 % limit; `noise` and the rest are dropped.
    expect(best.candidate.key).toBe('fix=0.3');
  });

  it('rides more races for fewer candidates at each rung, and the shipped game at every one', async () => {
    const calls: { key: string; races: number }[] = [];
    const result = await search(config(), problem, fakeGame(calls));
    expect(result.rungs.map((r) => [r.races, r.scored.length])).toEqual([
      [10, 60],
      [20, 20],
      [40, 7],
    ]);
    for (const races of [10, 20, 40]) {
      expect(calls).toContainEqual({ key: 'shipped', races });
    }
    // Each rung is sorted best first, and the next rung rides the best of it.
    const first = result.rungs[0]!.scored;
    expect(first.map((s) => s.verdict.loss)).toEqual(
      [...first.map((s) => s.verdict.loss)].sort((a, b) => a - b),
    );
    const second = new Set(result.rungs[1]!.scored.map((s) => s.candidate.key));
    for (const s of first.slice(0, 20)) expect(second.has(s.candidate.key)).toBe(true);
  });

  it('is the same search every time for one seed', async () => {
    const keys = async (seed: number): Promise<string[]> =>
      (await search(config({ seed }), problem, fakeGame())).rungs[0]!.scored.map(
        (s) => s.candidate.key,
      );
    expect(await keys(7)).toEqual(await keys(7));
    expect(await keys(7)).not.toEqual(await keys(8));
  });

  it('returns distinct finalists, best first, never the shipped game itself', async () => {
    const result = await search(config(), problem, fakeGame());
    const keys = result.finalists.map((f) => f.candidate.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain('shipped');
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.length).toBeLessThanOrEqual(3);
    const losses = result.finalists.map((f) => f.verdict.loss);
    expect(losses).toEqual([...losses].sort((a, b) => a - b));
    for (const f of result.finalists) expect(f.races).toBe(40);
  });

  it('says what it is doing as it goes', async () => {
    const lines: string[] = [];
    await search(config(), problem, fakeGame(), (line) => lines.push(line));
    expect(lines.join('\n')).toMatch(/rung 1 of 3: 60 candidates × 10 races/);
    expect(lines.join('\n')).toMatch(/trim/);
  });
});

describe('a shard of a search', () => {
  const list = Array.from({ length: 10 }, (_, i) => i);

  it('deals the candidates out round-robin: every one rides in exactly one shard', () => {
    expect(shardOf(list, { index: 1, of: 3 })).toEqual([0, 3, 6, 9]);
    expect(shardOf(list, { index: 2, of: 3 })).toEqual([1, 4, 7]);
    expect(shardOf(list, { index: 3, of: 3 })).toEqual([2, 5, 8]);
    expect(shardOf(list, { index: 1, of: 1 })).toEqual(list);
    expect(shardOf(list)).toEqual(list);
  });

  it('rides only its own slice of the same proposals, so the shards together are the whole first rung', async () => {
    const whole = await search(config(), problem, fakeGame());
    const keys = (r: typeof whole): string[] => r.rungs[0]!.scored.map((s) => s.candidate.key);
    const parts = await Promise.all(
      [1, 2, 3].map((index) => search(config({ shard: { index, of: 3 } }), problem, fakeGame())),
    );
    expect(parts.map((p) => p.rungs[0]!.scored.length)).toEqual([20, 20, 20]);
    expect(parts.flatMap(keys).sort()).toEqual(keys(whole).sort());
    // Same seeds for every shard: the shipped game scores the same on each, so losses compare.
    expect(new Set(parts.map((p) => p.shipped.verdict.loss)).size).toBe(1);
    expect(parts[0]!.shipped.verdict.loss).toBe(whole.shipped.verdict.loss);
  });
});
