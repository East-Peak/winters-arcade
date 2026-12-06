import { describe, expect, it } from 'vitest';
import type { Knob } from './knobs';
import { knobDiff, renderPack, type PackInput } from './pack';
import { problemById } from './problems';
import type { LeagueRow } from './quality';
import { candidateOf, type Scored } from './search';

const KNOBS: readonly Knob[] = [
  {
    path: 'TUNING.effort.fatigueFloor',
    lo: 0.75,
    hi: 1,
    step: 0.025,
    what: 'power left on empty Legs',
  },
  { path: 'GAME.chase.bonus', lo: 0.7, hi: 1.5, step: 0.05, what: 'catch-up help' },
];
const BASE = { 'TUNING.effort.fatigueFloor': 1, 'GAME.chase.bonus': 1.1 };

const row = (course: 'slice' | 'winters', style: string, winRate: number): LeagueRow => ({
  course,
  style,
  races: 300,
  field: 6,
  winRate,
  share: winRate * 6,
  podiumRate: 0.6,
  meanPlace: 3,
  busts: 0,
  dqRate: 0,
  leadChanges: 6,
  contenders: 3,
  openRate: 0.6,
  decidedAt: 300,
  winMargin: 0.4,
  podiumGap: 1,
  bunch: 0.7,
  solo: 0.2,
  off: 0.1,
});
const problem = problemById('slice-attacker');
const table = (attacker: number): LeagueRow[] => [
  row('slice', 'honest', 0.5),
  row('slice', 'attacker', attacker),
  row('winters', 'honest', 0.24),
];
const scored = (values: Record<string, number>, attacker: number, races: number): Scored => ({
  candidate: candidateOf(values),
  races,
  table: table(attacker),
  verdict: problem.score(table(attacker), table(0.96), { knobs: 1, distance: 0.6 }),
});

const input = (over: Partial<PackInput> = {}): PackInput => ({
  problem,
  rank: 1,
  of: 3,
  seed: 1,
  holdoutSeed: 99,
  knobs: KNOBS,
  base: BASE,
  search: scored({ 'TUNING.effort.fatigueFloor': 0.85 }, 0.3, 144),
  shippedSearch: scored({}, 0.96, 144),
  holdout: scored({ 'TUNING.effort.fatigueFloor': 0.85 }, 0.31, 300),
  shippedHoldout: scored({}, 0.95, 300),
  balance: { races: 500, enforced: 25, misses: [], unmeasured: [] },
  stories: [
    {
      label: 'typical attacker race',
      shipped: [
        'slice · attacker · seed 5 · 6 riders · 1st of 6, won by 3.0 s',
        '  line  you 80.0',
      ],
      proposed: ['slice · attacker · seed 5 · 6 riders · 3rd of 6, 1.0 s behind the winner'],
    },
  ],
  ...over,
});

describe('the knob diff', () => {
  it('lists each changed knob with its shipped and proposed value and what it does', () => {
    expect(knobDiff(KNOBS, BASE, { 'TUNING.effort.fatigueFloor': 0.85 })).toEqual([
      {
        path: 'TUNING.effort.fatigueFloor',
        shipped: 1,
        proposed: 0.85,
        what: 'power left on empty Legs',
      },
    ]);
  });
});

describe('the evidence pack', () => {
  const text = renderPack(input());

  it('opens with the problem and what the numbers say, and decides nothing', () => {
    expect(text).toMatch(/^# League proposal 1 of 3: slice-attacker/);
    expect(text).toContain('Reads as solved on the holdout races: **yes**');
    expect(text).toContain('25 of 25 enforced targets hold');
    expect(text).toContain('Nothing has been applied');
  });

  it('shows the change as a table and as the exact flags that reproduce it', () => {
    expect(text).toContain(
      '| `TUNING.effort.fatigueFloor` | 1 | 0.85 | power left on empty Legs |',
    );
    expect(text).toContain('--set TUNING.effort.fatigueFloor=0.85');
  });

  it('shows before and after: what moved, then both league tables on the holdout races', () => {
    expect(text).toContain('| slice | attacker | 95 % | 31 % |');
    expect(text).toContain('300 races per row, seed 99');
    expect(text.indexOf('Shipped')).toBeLessThan(text.indexOf('Proposed'));
    expect(text).toMatch(/slice\s+attacker\s+300/);
  });

  it('tells each story twice: the shipped game, then the proposal, on the same seed', () => {
    expect(text).toContain('### typical attacker race');
    expect(text).toContain('1st of 6, won by 3.0 s');
    expect(text).toContain('3rd of 6, 1.0 s behind the winner');
  });

  it('says what the search saw, apart from the holdout, so a lucky pick shows', () => {
    expect(text).toContain('144 races');
    expect(text).toMatch(/loss .* → /);
  });

  it('lists what is still wrong when it is not solved', () => {
    const unsolved = renderPack(input({ holdout: scored({ 'GAME.chase.bonus': 0.7 }, 0.9, 300) }));
    expect(unsolved).toContain('Reads as solved on the holdout races: **no**');
    expect(unsolved).toContain('the attacker wins 90 % on slice');
  });

  it('names the frozen targets a candidate breaks', () => {
    const broken = renderPack(
      input({ balance: { races: 500, enforced: 25, misses: ['casual.podium'], unmeasured: [] } }),
    );
    expect(broken).toContain('**breaks frozen targets**: casual.podium');
    expect(renderPack(input({ balance: null }))).toContain('Frozen balance targets: not run');
  });

  it('ends with what accepting it would take', () => {
    expect(text).toContain('npm run balance -- --check');
    expect(text).toContain('it.fails');
    expect(text).toContain('golden');
  });
});
