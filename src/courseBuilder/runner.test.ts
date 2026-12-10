import { describe, expect, it } from 'vitest';
import { makeManifest } from '../coursePipeline/manifest';
import { execute, orderStages, selectStages, statusRows, type BuilderStage } from './runner';
const stage = (
  id: string,
  deps: string[] = [],
  mode: BuilderStage['mode'] = 'automatic',
): BuilderStage => ({
  id,
  dependsOn: deps,
  mode,
  version: '1',
  versions: { builder: '1', execution: mode },
  inputs: [`${id}.in`],
  outputs: [`${id}.out`],
  requirement: `Read ${id}.in`,
  run: async () => undefined,
});
const stages = [
  stage('b', ['a']),
  stage('a'),
  stage('eyes', ['b'], 'agent-read'),
  stage('c', ['eyes']),
];
const read = () => 'bytes';
describe('builder contract', () => {
  it('orders deterministically and rejects duplicate ownership, missing deps and cycles', () => {
    expect(orderStages(stages).map((s) => s.id)).toEqual(['a', 'b', 'eyes', 'c']);
    expect(() => orderStages([stage('x'), stage('x')])).toThrow();
    expect(() => orderStages([stage('x', ['missing'])])).toThrow();
    expect(() => orderStages([stage('x', ['y']), stage('y', ['x'])])).toThrow();
    expect(() => orderStages([stage('x'), { ...stage('y'), outputs: ['x.out'] }])).toThrow();
  });
  it('selects ancestors for stage, descendants for from, validates flags', () => {
    expect([...selectStages(stages, { stage: 'b' })]).toEqual(['a', 'b']);
    expect([...selectStages(stages, { from: 'b' })]).toEqual(['b', 'eyes', 'c']);
    expect(() => selectStages(stages, { stage: 'missing' })).toThrow();
    expect(() => selectStages(stages, { stage: 'a', from: 'b' })).toThrow();
  });
  it('propagates changed, missing and unverified evidence without certifying snapshots', () => {
    const manifest = makeManifest('test', stages, read);
    expect(statusRows('test', stages, manifest, read).every((r) => r.state === 'fresh')).toBe(true);
    const rows = statusRows('test', stages, manifest, (p) => (p === 'a.in' ? undefined : read()));
    expect(rows.map((r) => r.state)).toEqual(['blocked', 'blocked', 'blocked', 'blocked']);
    expect(
      statusRows('test', stages, makeManifest('test', stages, read, false), read)[0]?.state,
    ).toBe('stale');
    expect(() => statusRows('other', stages, manifest, read)).toThrow('course');
  });
  it('dry-run never invokes producers, writes manifests or briefs', async () => {
    let writes = 0;
    const result = await execute('test', stages, undefined, read, {
      dryRun: true,
      writeBrief: () => {
        writes++;
      },
      save: () => {
        writes++;
      },
    });
    expect(writes).toBe(0);
    expect(result.rows.some((r) => r.state === 'fresh')).toBe(false);
  });
  it('runs ready independent branches, writes actionable briefs, never crosses a blocked dependency', async () => {
    const ran: string[] = [],
      briefs: string[] = [];
    const specs = [...stages, stage('independent')].map((s) => ({
      ...s,
      run: async () => {
        ran.push(s.id);
      },
    }));
    const result = await execute('test', specs, undefined, read, {
      writeBrief: (s, reason) => {
        briefs.push(`${s.id}:${reason}`);
      },
      save: () => {},
    });
    expect(ran).toEqual(['a', 'b', 'independent']);
    expect(briefs).toEqual(['eyes:Read eyes.in']);
    expect(result.rows.find((r) => r.id === 'c')?.state).toBe('blocked');
    expect(result.manifest.stages.eyes).toBeUndefined();
    const rerun = await execute('test', specs, result.manifest, read, {
      writeBrief: () => {},
      save: () => {},
    });
    expect(ran).toEqual(['a', 'b', 'independent']);
    expect(rerun.rows.find((r) => r.id === 'a')?.state).toBe('fresh');
  });
  it('from cannot bypass stale ancestors, failures and missing outputs earn no receipt', async () => {
    let runs = 0;
    const specs = stages.map((s) => ({
      ...s,
      run: async () => {
        runs++;
      },
    }));
    await execute('test', specs, undefined, read, {
      from: 'b',
      writeBrief: () => {},
      save: () => {},
    });
    expect(runs).toBe(0);
    const failure = await execute(
      'test',
      [
        {
          ...stage('a'),
          run: async () => {
            throw Error('broken');
          },
        },
      ],
      undefined,
      read,
      { writeBrief: () => {}, save: () => {} },
    );
    expect(failure.manifest.stages.a).toBeUndefined();
    expect(failure.rows[0]?.reason).toContain('broken');
    const missing = await execute(
      'test',
      [stage('a')],
      undefined,
      (p) => (p.endsWith('.out') ? undefined : 'x'),
      { writeBrief: () => {}, save: () => {} },
    );
    expect(missing.manifest.stages.a).toBeUndefined();
  });
});
it('keeps candidate-review blocks visible in later status without treating them as receipts', async () => {
  let calls = 0;
  const specs = [
    {
      ...stage('a'),
      run: async () => {
        calls++;
        return 'Candidate differs; review required';
      },
    },
  ];
  const result = await execute('test', specs, undefined, read, {
    writeBrief: () => {},
    save: () => {},
  });
  const row = statusRows('test', specs, result.manifest, read)[0]!;
  expect(row.state).toBe('blocked');
  expect(row.reason).toContain('Candidate differs');
  await execute('test', specs, result.manifest, read, { writeBrief: () => {}, save: () => {} });
  expect(calls).toBe(1);
  expect(result.manifest.stages.a).toBeUndefined();
  expect(statusRows('test', specs, result.manifest, () => 'new')[0]?.state).toBe('stale');
});
it('invalidates receipts when declared execution mode or version changes', () => {
  const specs = [stage('a')];
  const saved = makeManifest('test', specs, read);
  expect(statusRows('test', [{ ...specs[0]!, version: '2' }], saved, read)[0]?.state).toBe('stale');
  expect(statusRows('test', [{ ...specs[0]!, mode: 'agent-read' }], saved, read)[0]?.state).toBe(
    'blocked',
  );
});
