import { expect, it } from 'vitest';
import { makeManifest, staleStages, type Stage } from './manifest';
const files: Record<string, string> = {
  route: 'route-v1',
  osm: 'osm-v1',
  sheet: 'sheet-v1',
  frontage: 'frontage-v1',
  lap: 'lap-v1',
  dressing: 'dress-v1',
};
const read = (path: string) => files[path];
const stages: Stage[] = [
  {
    id: 'sheet',
    inputs: ['route', 'osm'],
    outputs: ['sheet'],
    versions: { schema: '1', compiler: '1' },
    dependsOn: [],
  },
  {
    id: 'frontage',
    inputs: ['sheet'],
    outputs: ['frontage'],
    versions: { kit: '1' },
    dependsOn: ['sheet'],
  },
  {
    id: 'dressing',
    inputs: ['lap', 'route'],
    outputs: ['dressing'],
    versions: { schema: '1' },
    dependsOn: ['frontage'],
  },
];
it('records source/output hashes and versions deterministically regardless of enumeration order', () => {
  const a = makeManifest('test', stages, read);
  const b = makeManifest(
    'test',
    [...stages].reverse().map((s) => ({
      ...s,
      inputs: [...s.inputs].reverse(),
      versions: Object.fromEntries(Object.entries(s.versions).reverse()),
    })),
    read,
  );
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  expect(a.stages.sheet!.inputs.route).toMatch(/^[a-f0-9]{64}$/);
  expect(staleStages(a, stages, read)).toEqual([]);
});
it('names stale causes and propagates them to downstream stages even with unchanged outputs', () => {
  const a = makeManifest('test', stages, read);
  const stale = staleStages(a, stages, (p) => (p === 'osm' ? 'changed' : read(p)));
  expect(stale.map((s) => s.id)).toEqual(['sheet', 'frontage', 'dressing']);
  expect(stale[0]!.reasons).toContain('input changed: osm');
  expect(stale[1]!.reasons).toContain('upstream stale: sheet');
});
it('fails closed on missing files, altered outputs, versions, new stages, and changed dependency contracts', () => {
  const a = makeManifest('test', stages, read);
  expect(() => makeManifest('test', stages, () => undefined)).toThrow(/missing/);
  expect(
    staleStages(a, stages, (p) => (p === 'frontage' ? undefined : read(p)))[0]!.reasons,
  ).toContain('output missing: frontage');
  expect(
    staleStages(a, stages, (p) => (p === 'dressing' ? 'tampered' : read(p)))[0]!.reasons,
  ).toContain('output changed: dressing');
  const next = structuredClone(stages);
  next[0]!.versions.compiler = '2';
  expect(staleStages(a, next, read)[0]!.reasons).toContain('versions changed');
  next[0]!.inputs.push('lap');
  expect(staleStages(a, next, read)[0]!.reasons).toContain('input changed: lap');
  expect(staleStages(undefined, stages, read)).toHaveLength(3);
});
it('rejects duplicate stage ids, missing dependencies, cycles and duplicate output owners', () => {
  for (const bad of [
    [...stages, stages[0]!],
    [{ ...stages[0]!, dependsOn: ['absent'] }],
    [{ ...stages[0]!, dependsOn: ['sheet'] }],
    [...stages, { ...stages[0]!, id: 'other' }],
  ])
    expect(() => makeManifest('test', bad, read)).toThrow();
});

it('never treats a baseline snapshot as proof of regeneration', () => {
  const snapshot = makeManifest('test', stages, read, false);
  expect(staleStages(snapshot, stages, read)[0]!.reasons).toContain('regeneration not attested');
});

it('requires the frontage map extract before loading a compiler or writing outputs', async () => {
  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(
    process.execPath,
    ['scripts/courses-frontage.mjs', '/nonexistent-built'],
    { encoding: 'utf8' },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain(
    'Usage: node scripts/courses-frontage.mjs <local-built directory> <local-maps directory>',
  );
});

it('tracks the actual game mapping consumed by the look generator', async () => {
  // @ts-expect-error Node-only JavaScript tooling.
  const { courseStages } = await import('../../scripts/course-manifest.mjs');
  expect(courseStages('cats-hill-classic').find((s: Stage) => s.id === 'look').inputs).toContain(
    'courses-src/cats-hill-classic/out/game.json',
  );
});
