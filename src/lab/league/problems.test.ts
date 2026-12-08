import { describe, expect, it } from 'vitest';
import { PROBLEMS, fairLimit, problemById, type Cost } from './problems';
import type { LeagueRow, RaceQuality } from './quality';

const row = (course: 'slice' | 'winters', style: string, over: Partial<LeagueRow>): LeagueRow => ({
  course,
  style,
  races: 100,
  field: 6,
  winRate: 0.2,
  share: 1.2,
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
  ...over,
});

/** The league as measured before any change: the attacker walks away with the slice. */
const shipped = (): LeagueRow[] => [
  row('slice', 'honest', { winRate: 0.52 }),
  row('slice', 'attacker', { winRate: 0.96 }),
  row('slice', 'wheel-sucker', { winRate: 0.07 }),
  row('slice', 'expert', { winRate: 0.72 }),
  row('winters', 'expert', { winRate: 0.42 }),
  row('winters', 'honest', { winRate: 0.24, openRate: 0.6, leadChanges: 20 }),
  row('winters', 'attacker', { winRate: 0.21 }),
  row('winters', 'wheel-sucker', { winRate: 0.1 }),
];
const change = (course: string, style: string, over: Partial<LeagueRow>): LeagueRow[] =>
  shipped().map((r) => (r.course === course && r.style === style ? { ...r, ...over } : r));
const FREE: Cost = { knobs: 0, distance: 0 };

describe('a fair share', () => {
  it('lets a style win about twice one rider’s share: 35 % of six, 17.5 % of twelve', () => {
    expect(fairLimit(6)).toBeCloseTo(0.35, 9);
    expect(fairLimit(12)).toBeCloseTo(0.175, 9);
  });
});

describe('the slice attacker problem', () => {
  const problem = problemById('slice-attacker');

  it('is the first problem the league knows, and says which races it needs', () => {
    expect(PROBLEMS.map((p) => p.id)).toContain('slice-attacker');
    expect(problem.cells).toContainEqual({ course: 'slice', style: 'attacker' });
    expect(problem.cells).toContainEqual({ course: 'winters', style: 'honest' });
    expect(() => problemById('nope')).toThrow(/nope/);
  });

  it('scores the shipped game as unsolved, and names the exploit', () => {
    const verdict = problem.score(shipped(), shipped(), FREE);
    expect(verdict.loss).toBeGreaterThan(1.5);
    expect(verdict.violations.join(' ')).toMatch(/attacker wins 96 % on slice/);
  });

  it('is solved when the attacker wins no more than its share and nothing else moved', () => {
    const fixed = change('slice', 'attacker', { winRate: 0.3 });
    const verdict = problem.score(fixed, shipped(), FREE);
    expect(verdict.violations).toEqual([]);
    expect(verdict.loss).toBe(0);
  });

  it('holds a scripted style to the expert: no more wins than the expert on the same course, plus three points', () => {
    const loss = (attacker: number): number =>
      problem.score(change('slice', 'attacker', { winRate: attacker }), shipped(), FREE).loss;
    expect(loss(0.9)).toBeGreaterThan(loss(0.8));
    expect(loss(0.8)).toBeGreaterThan(0);
    // The expert wins 72 %: at 75 % and under, the script is not beating the best rider there is.
    expect(loss(0.75)).toBe(0);
    expect(loss(0.3)).toBe(0);
    expect(problem.cells).toContainEqual({ course: 'slice', style: 'expert' });
    expect(problem.cells).toContainEqual({ course: 'winters', style: 'expert' });
    const verdict = problem.score(shipped(), shipped(), FREE);
    expect(verdict.violations.join(' ')).toMatch(
      /attacker wins 96 % on slice \(the expert wins 72 %\)/,
    );
  });

  it('rides a family of attackers, and counts the fix only against the best of them', () => {
    const family = problem.cells.filter((c) => c.course === 'slice' && c.style === 'attacker');
    expect(family.map((c) => c.as ?? c.style)).toEqual(
      expect.arrayContaining(['attacker', 'attacker:keeps-0.3', 'attacker:keeps-0.5']),
    );
    expect(family.length).toBeGreaterThanOrEqual(7);
    // …and the strongest position policy (round 4): sit on the wheels until 1,000 m out, then go.
    expect(family.find((c) => c.as === 'attacker:sits-1000')?.policy).toEqual([
      'LAB.attackSitUntil=1000',
      'LAB.attackGap=4',
    ]);
    // The strongest policy an attacker search has found so far (round 3) rides with the family.
    expect(family.find((c) => c.as === 'attacker:waits-40')?.policy).toEqual([
      'LAB.attackFirst=40',
      'LAB.attackGap=4',
    ]);
    expect(family.find((c) => c.as === 'attacker:keeps-0.3')?.policy).toEqual([
      'LAB.attackerReserve=0.3',
    ]);
    // The script is beaten, but the attacker who keeps some Legs still walks away.
    const half = [
      ...change('slice', 'attacker', { winRate: 0.3 }),
      row('slice', 'attacker:keeps-0.3', { winRate: 0.94 }),
    ];
    const verdict = problem.score(half, shipped(), FREE);
    expect(verdict.violations.join(' ')).toMatch(/attacker:keeps-0\.3 wins 94 % on slice/);
    expect(verdict.loss).toBeGreaterThan(1);
    const whole = [
      ...change('slice', 'attacker', { winRate: 0.3 }),
      row('slice', 'attacker:keeps-0.3', { winRate: 0.2 }),
    ];
    expect(problem.score(whole, shipped(), FREE).violations).toEqual([]);
  });

  it('will not buy the fix with the honest rider’s race', () => {
    const fixed = change('slice', 'attacker', { winRate: 0.3 });
    const worse = fixed.map((r) =>
      r.course === 'slice' && r.style === 'honest' ? { ...r, winRate: 0.3 } : r,
    );
    const verdict = problem.score(worse, shipped(), FREE);
    expect(verdict.loss).toBeGreaterThan(0.5);
    expect(verdict.violations.join(' ')).toMatch(/honest.*slice.*52 % to 30 %/);
    // A few points either way is noise, not harm.
    const near = fixed.map((r) =>
      r.course === 'slice' && r.style === 'honest' ? { ...r, winRate: 0.49 } : r,
    );
    expect(problem.score(near, shipped(), FREE).loss).toBe(0);
  });

  it('will not buy it with a less open full lap', () => {
    const fixed = change('slice', 'attacker', { winRate: 0.3 });
    const closed = fixed.map((r) =>
      r.course === 'winters' && r.style === 'honest' ? { ...r, openRate: 0.4 } : r,
    );
    const quiet = fixed.map((r) =>
      r.course === 'winters' && r.style === 'honest' ? { ...r, leadChanges: 12 } : r,
    );
    expect(problem.score(closed, shipped(), FREE).violations.join(' ')).toMatch(/winters.*open/);
    expect(problem.score(quiet, shipped(), FREE).violations.join(' ')).toMatch(/lead changes/);
  });

  it('will not trade one dominant style for another, nor kill sitting in', () => {
    const fixed = change('slice', 'attacker', { winRate: 0.3 });
    const sucker = fixed.map((r) => (r.style === 'wheel-sucker' ? { ...r, winRate: 0.5 } : r));
    expect(problem.score(sucker, shipped(), FREE).violations.join(' ')).toMatch(/wheel-sucker/);
    const dead = fixed.map((r) =>
      r.course === 'winters' && r.style === 'wheel-sucker' ? { ...r, winRate: 0 } : r,
    );
    expect(problem.score(dead, shipped(), FREE).loss).toBeGreaterThan(0);
  });

  it('charges a little for every knob moved, so the smaller of two equal fixes wins', () => {
    const fixed = change('slice', 'attacker', { winRate: 0.3 });
    const small = problem.score(fixed, shipped(), { knobs: 1, distance: 0.2 }).loss;
    const large = problem.score(fixed, shipped(), { knobs: 3, distance: 0.9 }).loss;
    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
    // …but never so much that an unsolved problem looks better than a solved one.
    expect(large).toBeLessThan(problem.score(shipped(), shipped(), FREE).loss);
  });

  it('scores what it has when a course was not ridden', () => {
    const sliceOnly = (rows: LeagueRow[]): LeagueRow[] => rows.filter((r) => r.course === 'slice');
    const verdict = problem.score(
      sliceOnly(change('slice', 'attacker', { winRate: 0.3 })),
      sliceOnly(shipped()),
      FREE,
    );
    expect(verdict.loss).toBe(0);
  });

  it('falls back to 2.1 fair shares of the field when the expert was not ridden', () => {
    const twelve = shipped()
      .filter((r) => r.style !== 'expert')
      .map((r) => ({ ...r, field: 12 }));
    const fixed = twelve.map((r) =>
      r.course === 'slice' && r.style === 'attacker' ? { ...r, winRate: 0.3 } : r,
    );
    // 30 % is under the limit for six riders and far over it for twelve.
    expect(problem.score(fixed, twelve, FREE).violations.join(' ')).toMatch(/attacker wins 30 %/);
  });
});

describe('the best-attacker problem', () => {
  const problem = problemById('slice-best-attacker');

  it('turns the search round: the loss is lower the more the attacker wins', () => {
    expect(problem.cells).toEqual([
      { course: 'slice', style: 'attacker' },
      { course: 'slice', style: 'expert' },
    ]);
    const at = (winRate: number): number =>
      problem.score([row('slice', 'attacker', { winRate })], [], { knobs: 2, distance: 1 }).loss;
    expect(at(0.9)).toBeLessThan(at(0.4));
    expect(at(1)).toBe(0);
  });

  it('says whether the best attacker found is over the limit', () => {
    const over = problem.score([row('slice', 'attacker', { winRate: 0.6 })], [], FREE);
    expect(over.violations.join(' ')).toMatch(/wins 60 % on slice/);
    expect(
      problem.score([row('slice', 'attacker', { winRate: 0.2 })], [], FREE).violations,
    ).toEqual([]);
  });
});

describe('the races a problem asks to be told', () => {
  const race = (style: string, i: number, over: Partial<RaceQuality>): RaceQuality => ({
    course: 'slice',
    style,
    seed: i,
    field: 6,
    place: 3,
    dq: false,
    busts: 0,
    leadChanges: 4,
    contenders: 3,
    decidedAt: 300,
    winMargin: 0.5,
    podiumGap: 1,
    bunch: 0.7,
    solo: 0.2,
    off: 0.1,
    ...over,
  });

  it('are a typical attacker race, the attacker’s most lopsided win and the honest rider’s worst day', () => {
    const races = [
      race('attacker', 1, { place: 1, winMargin: 0.3, decidedAt: 200 }),
      race('attacker', 2, { place: 1, winMargin: 6, decidedAt: 1900 }),
      race('attacker', 3, { place: 4 }),
      race('attacker', 4, { place: 3 }),
      race('attacker', 5, { place: 5 }),
      race('honest', 6, { place: 2 }),
      race('honest', 7, { place: 6, off: 0.8 }),
    ];
    const stories = problemById('slice-attacker').stories(races);
    expect(stories.map((s) => [s.label, s.race.seed])).toEqual([
      ['typical attacker race', 4],
      ['worst case: the attacker’s biggest win', 2],
      ['the honest rider’s worst race', 7],
    ]);
  });

  it('tells fewer when there is less to tell', () => {
    const stories = problemById('slice-attacker').stories([race('attacker', 1, { place: 4 })]);
    expect(stories.map((s) => s.label)).toEqual(['typical attacker race']);
  });
});

describe('the winters twelve-rider problem', () => {
  const problem = problemById('winters-pack12');
  const at12 = (style: string, over: Partial<LeagueRow>): LeagueRow =>
    row('winters', style, { field: 12, ...over });
  /** The league as measured: the bunch rides away from an honest rider. */
  const baseline = (): LeagueRow[] => [
    at12('honest', { winRate: 0.08, share: 0.96, off: 0.4, openRate: 0.48 }),
    at12('wheel-sucker', { winRate: 0.027, share: 0.32, off: 0.39 }),
    at12('attacker', { winRate: 0.047, share: 0.56, off: 0.22 }),
    at12('shelter-crosser', { winRate: 0, share: 0, dqRate: 1 }),
  ];
  const tweak = (style: string, over: Partial<LeagueRow>): LeagueRow[] =>
    baseline().map((r) => (r.style === style ? { ...r, ...over } : r));
  /** A fix that reads like the six-rider race: off the back 16 %, share 1.6, nothing else moved. */
  const solved = (): LeagueRow[] =>
    tweak('honest', { winRate: 0.133, share: 1.6, off: 0.16, openRate: 0.55 });
  const loss = (table: LeagueRow[], cost: Cost = FREE): number =>
    problem.score(table, baseline(), cost).loss;

  it('rides the honest rider and the three other styles on winters, twelve riders, one lap', () => {
    expect(problem.target).toEqual({ course: 'winters', style: 'honest' });
    expect(problem.cells).toEqual([
      { course: 'winters', style: 'honest' },
      { course: 'winters', style: 'wheel-sucker' },
      { course: 'winters', style: 'attacker' },
      { course: 'winters', style: 'shelter-crosser' },
    ]);
    expect(problem.setup).toEqual({ field: 12, laps: 1 });
  });

  it('searches the chase and bunch-pace knobs by default', () => {
    expect(problem.knobs).toEqual([
      'GAME.chase.bonus',
      'GAME.chase.from',
      'GAME.chase.full',
      'GAME.hesitate.share',
      'GAME.block.floor',
      'GAME.aiAttackShare',
    ]);
  });

  it('scores the shipped game as unsolved, and says how', () => {
    const verdict = problem.score(baseline(), baseline(), FREE);
    expect(verdict.loss).toBeGreaterThan(1);
    expect(verdict.violations.join(' ')).toMatch(/off the back 40 %/);
    expect(verdict.violations.join(' ')).toMatch(/share of fair is 0\.96/);
  });

  it('is solved at 16 % off the back and a share of 1.6, for free', () => {
    const verdict = problem.score(solved(), baseline(), FREE);
    expect(verdict.violations).toEqual([]);
    expect(verdict.loss).toBe(0);
  });

  it('prefers a fix the nearer it gets, on both numbers', () => {
    const off = (x: number): number => loss(tweak('honest', { off: x, share: 1.6 }));
    expect(off(0.4)).toBeGreaterThan(off(0.25));
    expect(off(0.25)).toBeGreaterThan(off(0.16));
    const share = (x: number): number => loss(tweak('honest', { off: 0.16, share: x }));
    expect(share(0.96)).toBeGreaterThan(share(1.3));
    expect(share(1.3)).toBeGreaterThan(share(1.6));
    // Over the mark is no better than under it: a bunch that lets the honest rider win is another game.
    expect(share(2.4)).toBeGreaterThan(share(1.9));
  });

  it('rejects a fix that lets the wheel-sucker win as much as the honest rider, or 0.8 of a share', () => {
    const sucker = (share: number): LeagueRow[] =>
      solved().map((r) => (r.style === 'wheel-sucker' ? { ...r, share } : r));
    expect(problem.score(sucker(1.6), baseline(), FREE).violations.join(' ')).toMatch(
      /wheel-sucker/,
    );
    expect(problem.score(sucker(0.85), baseline(), FREE).violations.join(' ')).toMatch(
      /wheel-sucker/,
    );
    expect(problem.score(sucker(0.7), baseline(), FREE).violations).toEqual([]);
    // Below 0.8 but above a weak honest rider's share still fails: sitting in must stay behind honest.
    const weak = tweak('honest', { share: 0.6, off: 0.16 }).map((r) =>
      r.style === 'wheel-sucker' ? { ...r, share: 0.7 } : r,
    );
    expect(problem.score(weak, baseline(), FREE).violations.join(' ')).toMatch(/wheel-sucker/);
    expect(loss(sucker(1.6))).toBeGreaterThan(loss(baseline()));
  });

  it('rejects a fix that makes the attacker a cheat code: 1.3 shares or more', () => {
    const attacker = (share: number): LeagueRow[] =>
      solved().map((r) => (r.style === 'attacker' ? { ...r, share } : r));
    expect(problem.score(attacker(1.2), baseline(), FREE).violations).toEqual([]);
    expect(problem.score(attacker(1.4), baseline(), FREE).violations.join(' ')).toMatch(
      /attacker.*1\.40/,
    );
    expect(loss(attacker(1.4))).toBeGreaterThan(loss(baseline()));
  });

  it('rejects a fix that lets the line-crosser get away with it: disqualified under 85 % of races', () => {
    const crosser = (dqRate: number): LeagueRow[] =>
      solved().map((r) => (r.style === 'shelter-crosser' ? { ...r, dqRate } : r));
    expect(problem.score(crosser(0.85), baseline(), FREE).violations).toEqual([]);
    expect(problem.score(crosser(0.7), baseline(), FREE).violations.join(' ')).toMatch(
      /shelter-crosser.*70 %/,
    );
    expect(loss(crosser(0.7))).toBeGreaterThan(loss(baseline()));
  });

  it('rejects a fix that closes the last kilometre: races open under 48 %', () => {
    const open = (openRate: number): LeagueRow[] => tweak('honest', { ...solved()[0], openRate });
    expect(problem.score(open(0.48), baseline(), FREE).violations).toEqual([]);
    expect(problem.score(open(0.4), baseline(), FREE).violations.join(' ')).toMatch(
      /only 40 % of races are open/,
    );
    expect(loss(open(0.4))).toBeGreaterThan(loss(baseline()));
  });

  it('scores what it has when a style was not ridden', () => {
    const honestOnly = solved().filter((r) => r.style === 'honest');
    expect(problem.score(honestOnly, baseline(), FREE).loss).toBe(0);
    expect(problem.score([], [], FREE).loss).toBe(0);
  });

  it('charges a little for every knob moved, never more than an unsolved game costs', () => {
    const small = loss(solved(), { knobs: 1, distance: 0.2 });
    const large = loss(solved(), { knobs: 3, distance: 0.9 });
    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThan(loss(baseline()));
  });

  it('tells the honest rider’s worst race and a typical one', () => {
    const race = (i: number, off: number): RaceQuality => ({
      course: 'winters',
      style: 'honest',
      seed: i,
      field: 12,
      place: 6,
      dq: false,
      busts: 0,
      leadChanges: 4,
      contenders: 3,
      decidedAt: 300,
      winMargin: 0.5,
      podiumGap: 1,
      bunch: 0.5,
      solo: 0.1,
      off,
    });
    const stories = problem.stories([race(1, 0.1), race(2, 0.9), race(3, 0.4)]);
    expect(stories.map((s) => [s.label, s.race.seed])).toEqual([
      ['a typical honest race', 3],
      ['the honest rider’s worst race', 2],
    ]);
  });
});

describe('a problem’s own defaults', () => {
  it('only the twelve-rider problem sets a field, laps and knobs', () => {
    expect(problemById('slice-attacker').setup).toBeUndefined();
    expect(problemById('slice-attacker').knobs).toBeUndefined();
  });
});
