import { describe, expect, it } from 'vitest';
import { defaultOptions } from './cli';
import { SCENARIOS } from './scenarios';
import { PERSONAS } from './personas';
import { assemble, planJobs, raceSeed, runJob, selection, TARGET_SCENARIOS } from './plan';
import { summarizeScenario, summarizePersona } from './metrics';
import { evaluateTargets } from './targets';
import { fakeRecord } from './testRecords';

const opts = (over: Partial<ReturnType<typeof defaultOptions>> = {}) => ({
  ...defaultOptions(),
  ...over,
});

describe('selection', () => {
  it('runs everything by default', () => {
    const s = selection(opts());
    expect(s.personas).toEqual([...PERSONAS]);
    expect(s.scenarios).toEqual(SCENARIOS.map((x) => x.id));
  });

  it('--only personas runs no scenarios; --only scenarios runs no reported personas', () => {
    expect(selection(opts({ only: 'personas' })).scenarios).toEqual([]);
    const s = selection(opts({ only: 'scenarios' }));
    expect(s.personas).toEqual([]);
    expect(s.scenarios.length).toBe(SCENARIOS.length);
  });

  it('--only targets runs just what the targets read', () => {
    const s = selection(opts({ only: 'targets' }));
    expect(s.personas).toEqual([...PERSONAS]);
    expect(s.scenarios).toContain('drop-4-summit');
    expect(s.scenarios).toContain('bust');
    expect(s.scenarios).not.toContain('drop-2-500');
  });

  it('--scenario runs just those scenarios, and only the personas asked for', () => {
    const s = selection(opts({ scenarios: ['drop-4-summit'] }));
    expect(s.scenarios).toEqual(['drop-4-summit']);
    expect(s.personas).toEqual([]);
    expect(selection(opts({ scenarios: ['bust'], personas: ['casual'] })).personas).toEqual([
      'casual',
    ]);
  });

  it('--persona restricts the personas that are run and reported', () => {
    expect(selection(opts({ personas: ['casual', 'expert'] })).personas).toEqual([
      'casual',
      'expert',
    ]);
  });
});

describe('--field', () => {
  it('rides every job at that field size, and none at the shipped size without it', () => {
    expect(
      planJobs(opts({ races: 5, field: 6, only: 'personas' })).every((j) => j.field === 6),
    ).toBe(true);
    expect(planJobs(opts({ races: 5, only: 'personas' })).some((j) => 'field' in j)).toBe(false);
  });

  it('a six-rider job races six riders', () => {
    const [record] = runJob({ course: 'slice', persona: 'competent', from: 0, to: 1, field: 6 }, 1);
    expect(record?.ids).toHaveLength(6);
  });
});

describe('planJobs', () => {
  it('always adds the competent baseline when a scenario is run, and splits into chunks', () => {
    const jobs = planJobs(opts({ races: 25, only: 'scenarios' }), 10);
    expect(jobs.some((j) => j.persona === 'competent' && j.scenario === undefined)).toBe(true);
    const ranges = jobs.filter((j) => j.scenario === 'bust').map((j) => [j.from, j.to]);
    expect(ranges).toEqual([
      [0, 10],
      [10, 20],
      [20, 25],
    ]);
  });
});

describe('runJob and assemble', () => {
  it('give the same records however the races are chunked', () => {
    const o = opts({ races: 6, personas: ['casual'], only: 'personas', seed: 9 });
    const a = assemble(
      o,
      selection(o),
      planJobs(o, 2).map((j) => runJob(j, o.seed)),
      planJobs(o, 2),
    );
    const b = assemble(
      o,
      selection(o),
      planJobs(o, 6).map((j) => runJob(j, o.seed)),
      planJobs(o, 6),
    );
    expect(a).toEqual(b);
    expect(a.personas['casual']).toHaveLength(6);
  });

  it('seeds races from the master seed and index only', () => {
    expect(raceSeed(1, 5)).toBe(raceSeed(1, 5));
    expect(raceSeed(1, 5)).not.toBe(raceSeed(2, 5));
    expect(raceSeed(1, 5)).not.toBe(raceSeed(1, 6));
  });

  it('pairs a scenario with the same seeds as the competent baseline', () => {
    const o = opts({ races: 3, only: 'scenarios', seed: 4 });
    const sel = { personas: [], scenarios: ['ablate-push'] };
    const jobs = planJobs(o, 10, sel);
    const r = assemble(
      o,
      sel,
      jobs.map((j) => runJob(j, o.seed)),
      jobs,
    );
    expect(r.baseline.map((x) => x.seed)).toEqual(r.scenarios['ablate-push']!.map((x) => x.seed));
  });
});

describe('--only targets', () => {
  it('covers every scenario and persona the targets read', () => {
    const sc = summarizeScenario([fakeRecord()], [fakeRecord()]);
    const p = summarizePersona([fakeRecord()]);
    const results = evaluateTargets({
      personas: Object.fromEntries(PERSONAS.map((id) => [id, p])),
      scenarios: Object.fromEntries(
        [...TARGET_SCENARIOS, 'sly-gain'].map((id) => [id, { ...sc, drop: { backWithinRate: 1 } }]),
      ),
      pooledField: { diesel: 0.2 },
    } as never);
    expect(results.filter((r) => r.status === 'SKIP')).toEqual([]);
  });
});
