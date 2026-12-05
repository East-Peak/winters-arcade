import { describe, expect, it } from 'vitest';
import { fakeRecord } from '../testRecords';
import type { Knob } from './knobs';
import { measure, night, type NightDeps, type NightOptions } from './night';
import { raceQuality, type RaceQuality } from './quality';
import type { LeagueJob, ToldRace } from './run';
import type { RaceTrace } from './trace';

const KNOBS: readonly Knob[] = [
  { path: 'fix', lo: 0, hi: 1, step: 0.1, what: 'the share of races the attacker wins' },
  { path: 'noise', lo: 0, hi: 10, step: 1, what: 'does nothing' },
  { path: 'breaks', lo: 0, hi: 1, step: 1, what: 'breaks a frozen target' },
];
const BASE = { fix: 1, noise: 5, breaks: 0 };

const valueOf = (set: readonly string[], path: string): number => {
  const spec = set.find((s) => s.startsWith(`${path}=`));
  return spec ? Number(spec.slice(path.length + 1)) : BASE[path as keyof typeof BASE];
};
const trace: RaceTrace = {
  line: 2000,
  ids: ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'],
  opening: 1,
  takes: [],
  km: { toGo: 1000, t: 40, behind: [0, 1, 1.5, 4, 5, 6] },
  moments: [],
  samples: [],
  firstAcross: 0,
};

/** A stand-in game: under `fix=x` the attacker wins the first x of its slice races; all else is steady. */
function fakeDeps(over: Partial<NightDeps> = {}) {
  const jobs: LeagueJob[] = [];
  const balanced: string[][] = [];
  const told: { job: LeagueJob; index: number }[] = [];
  const one = (job: LeagueJob, i: number): RaceQuality => {
    const share =
      job.style === 'attacker' && job.course === 'slice'
        ? valueOf(job.set, 'fix')
        : job.style === 'honest'
          ? 0.5
          : job.style === 'expert'
            ? 0.32
            : 0.1;
    const won = (i * 7919 + job.seed) % 100 < share * 100;
    const record = fakeRecord(won ? 1 : 3, { persona: job.style, course: job.course, seed: i });
    return { ...raceQuality(record, trace), style: job.as ?? job.style, field: job.field ?? 6 };
  };
  const deps: NightDeps = {
    base: BASE,
    ride: (batch) => {
      jobs.push(...batch);
      return Promise.resolve(
        batch.map((job) =>
          Array.from({ length: job.to - job.from }, (_, k) => one(job, job.from + k)),
        ),
      );
    },
    tell: (job, index): Promise<ToldRace> => {
      told.push({ job, index });
      const record = fakeRecord(1, { persona: job.style, course: job.course, seed: index });
      return Promise.resolve({ record, trace, quality: raceQuality(record, trace) });
    },
    balance: (set, races) => {
      balanced.push([...set]);
      const broken = valueOf(set, 'breaks') === 1;
      return Promise.resolve({
        races,
        enforced: 25,
        misses: broken ? ['casual.podium'] : [],
        unmeasured: [],
      });
    },
    log: () => {},
    ...over,
  };
  return { deps, jobs, balanced, told };
}

const options = (over: Partial<NightOptions> = {}): NightOptions => ({
  problem: 'slice-attacker',
  seed: 3,
  knobs: KNOBS,
  candidates: 30,
  rungs: [16, 32],
  keep: 1 / 3,
  finalists: 2,
  holdoutRaces: 64,
  balanceRaces: 500,
  ...over,
});

describe('measuring the league', () => {
  it('rides every style on every course in chunks and returns the table and its text', async () => {
    const { deps, jobs } = fakeDeps();
    const run = await measure(
      {
        courses: ['slice', 'winters'],
        styles: ['honest', 'attacker'],
        races: 20,
        seed: 1,
        set: [],
      },
      deps,
    );
    expect(run.table.map((r) => `${r.course}/${r.style}/${r.races}`)).toEqual([
      'slice/honest/20',
      'slice/attacker/20',
      'winters/honest/20',
      'winters/attacker/20',
    ]);
    expect(run.races).toHaveLength(80);
    expect(run.text).toContain('20 races per style per course, seed 1');
    expect(run.text).toMatch(/slice\s+attacker/);
    // Chunks of eight: 0–8, 8–16, 16–20 for each of the four cells.
    expect(jobs).toHaveLength(12);
    expect(jobs.filter((j) => j.to - j.from === 4)).toHaveLength(4);
  });

  it('rides a problem’s rows instead when given them, variants under their own names', async () => {
    const { deps, jobs } = fakeDeps();
    const run = await measure(
      {
        courses: ['slice'],
        styles: ['honest'],
        races: 8,
        seed: 1,
        set: ['noise=3'],
        cells: [
          { course: 'slice', style: 'expert' },
          { course: 'slice', style: 'attacker', as: 'attacker:late', policy: ['fix=0.5'] },
        ],
      },
      deps,
    );
    expect(jobs.map((j) => [j.style, j.as, j.policy, j.set])).toEqual([
      ['expert', undefined, undefined, ['noise=3']],
      ['attacker', 'attacker:late', ['fix=0.5'], ['noise=3']],
    ]);
    expect(run.table).toHaveLength(2);
  });

  it('passes the tuning, the field size and the lap count to every job', async () => {
    const { deps, jobs } = fakeDeps();
    const run = await measure(
      {
        courses: ['slice'],
        styles: ['honest'],
        races: 8,
        seed: 5,
        set: ['fix=0.5'],
        field: 12,
        laps: 2,
      },
      deps,
    );
    expect(jobs[0]).toMatchObject({ seed: 5, set: ['fix=0.5'], field: 12, laps: 2 });
    expect(run.text).toContain('12 riders');
    expect(run.text).toContain('2 laps');
    expect(run.text).toContain('fix=0.5');
  });
});

describe('a night of the league', () => {
  it('writes an index, a pack per finalist and the proposal as data', async () => {
    const { deps } = fakeDeps();
    const run = await night(options(), deps);
    const names = Object.keys(run.files).sort();
    expect(names).toContain('README.md');
    expect(names).toContain('candidate-1.md');
    expect(names).toContain('proposal.json');
    expect(names).toContain('search.json');
    const proposal = JSON.parse(run.files['proposal.json'] as string);
    expect(proposal.problem).toBe('slice-attacker');
    expect(proposal.finalists[0].set[0]).toMatch(/^fix=0\.[0-3]/);
    expect(proposal.finalists[0].holdout.violations).toEqual([]);
    expect(proposal.applied).toBe(false);
  });

  it('judges the finalists on fresh races the search never saw', async () => {
    const { deps, jobs } = fakeDeps();
    const run = await night(options(), deps);
    const seeds = [...new Set(jobs.map((j) => j.seed))];
    expect(seeds).toHaveLength(2);
    expect(seeds[0]).toBe(3);
    const holdout = jobs.filter((j) => j.seed === seeds[1]);
    expect(Math.max(...holdout.map((j) => j.to))).toBe(64);
    // Only the shipped game and the finalists ride them.
    expect(new Set(holdout.map((j) => j.set.join(' '))).size).toBe(run.finalists.length + 1);
    expect(run.files['candidate-1.md']).toContain('64 races');
  });

  it('checks the frozen balance targets under every finalist, with its own tuning', async () => {
    const { deps, balanced } = fakeDeps();
    const run = await night(options(), deps);
    expect(balanced).toHaveLength(run.finalists.length);
    expect(balanced[0]).toEqual(run.finalists[0]!.set);
    expect(run.files['candidate-1.md']).toContain('25 of 25 enforced targets hold');
  });

  it('ranks a finalist that breaks a frozen target below every one that does not', async () => {
    // Every candidate that fixes the exploit also carries `breaks` unless trimmed: make it sticky.
    const { deps } = fakeDeps({
      balance: (set, races) =>
        Promise.resolve({
          races,
          enforced: 25,
          misses: set.some((s) => /^fix=0\.[0-2]$/.test(s)) ? ['casual.podium'] : [],
          unmeasured: [],
        }),
    });
    const run = await night(options({ finalists: 3 }), deps);
    const holds = run.finalists.map((f) => f.balance?.misses.length === 0);
    expect(holds).toEqual([...holds].sort((a, b) => Number(b) - Number(a)));
    const broken = run.finalists.findIndex((f) => (f.balance?.misses.length ?? 0) > 0);
    if (broken >= 0) {
      expect(run.files[`candidate-${broken + 1}.md`]).toContain('casual.podium');
      expect(run.files['README.md']).toMatch(/breaks frozen targets/);
    }
  });

  it('skips the balance check when asked, and says so in the pack', async () => {
    const { deps, balanced } = fakeDeps();
    const run = await night(options({ balanceRaces: 0 }), deps);
    expect(balanced).toEqual([]);
    expect(run.files['candidate-1.md']).toContain('not run');
  });

  it('tells the same races under the shipped game and under the proposal', async () => {
    const { deps, told } = fakeDeps();
    const run = await night(options({ finalists: 1 }), deps);
    expect(told.length).toBeGreaterThanOrEqual(4);
    const shipped = told.filter((t) => t.job.set.length === 0);
    const proposed = told.filter((t) => t.job.set.length > 0);
    expect(shipped.map((t) => `${t.job.style}/${t.index}`)).toEqual(
      proposed.map((t) => `${t.job.style}/${t.index}`),
    );
    for (const t of told) expect(t.job.to).toBe(t.index + 1);
    expect(run.files['candidate-1.md']).toContain('typical attacker race');
  });

  it('carries the field size and lap count through the search, the holdout and the pack', async () => {
    const { deps, jobs } = fakeDeps();
    const run = await night(options({ field: 12, laps: 3 }), deps);
    for (const job of jobs) expect(job).toMatchObject({ field: 12, laps: 3 });
    expect(run.files['README.md']).toContain('12 riders');
    expect(run.files['README.md']).toContain('3 laps');
  });

  it('rides everything under a fixed tuning when given one, the shipped game and the balance check too', async () => {
    const { deps, jobs, balanced, told } = fakeDeps();
    const run = await night(options({ fixed: ['noise=7'], finalists: 1 }), deps);
    for (const job of jobs) expect(job.set[0]).toBe('noise=7');
    for (const set of balanced) expect(set[0]).toBe('noise=7');
    for (const t of told) expect(t.job.set[0]).toBe('noise=7');
    expect(run.files['README.md']).toContain('noise=7');
  });

  it('rides every variant of a style as its own row, never one in place of another', async () => {
    const { deps, jobs } = fakeDeps();
    const run = await night(options({ finalists: 1 }), deps);
    const ridden = new Set(jobs.filter((j) => j.course === 'slice').map((j) => j.as ?? j.style));
    for (const name of ['attacker', 'attacker:keeps-0.3', 'attacker:waits-40']) {
      expect(ridden.has(name), name).toBe(true);
    }
    const styles = run.finalists[0]!.holdout.table.map((r) => `${r.course}/${r.style}`);
    expect(new Set(styles).size).toBe(styles.length);
    expect(styles).toContain('slice/attacker:waits-40');
    // The pack's before-and-after names each variant on its own line.
    expect(run.files['candidate-1.md']).toContain('| slice | attacker:waits-40 |');
  });

  it('tells a variant’s race under the variant’s own policy', async () => {
    const { deps, told } = fakeDeps();
    await night(options({ finalists: 1 }), deps);
    for (const t of told) {
      if (t.job.as === undefined) expect(t.job.policy).toBeUndefined();
      else expect(t.job.policy?.length).toBeGreaterThan(0);
    }
  });

  it('writes the same files for the same seed, and never the wall clock', async () => {
    const a = await night(options(), fakeDeps().deps);
    const b = await night(options(), fakeDeps().deps);
    expect(a.files).toEqual(b.files);
  });

  it('says so plainly when the search finds nothing', async () => {
    const { deps } = fakeDeps();
    const run = await night(options({ candidates: 0 }), deps);
    expect(run.finalists).toEqual([]);
    expect(run.files['README.md']).toContain('No candidate');
  });
});
