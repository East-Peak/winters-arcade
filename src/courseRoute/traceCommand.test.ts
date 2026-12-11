import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import * as prettier from 'prettier';
import { runTrace } from './traceCommand';
import { parseRouteGpx } from '../courseRing/ringFromRoute';

let root: string;
beforeEach(() => {
  root = mkdtempSync(resolve('src/courseRoute/.trace-test-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});
const input = '<gpx><rte><rtept lat="0" lon="0"/><rtept lat="0" lon="0.005"/></rte></gpx>';
function fixture() {
  const file = resolve(root, 'input.gpx');
  writeFileSync(file, input);
  return file;
}
it('writes all three files, reports results, refuses overwrite, and accepts --force', async () => {
  const file = fixture();
  const args = [
    'copper-circuit',
    '--',
    '--from',
    file,
    '--name',
    'Copper Circuit',
    '--note',
    'Synthetic shared route',
  ];
  const report = await runTrace(args, root);
  const folder = resolve(root, 'courses-src/copper-circuit');
  const original = readFileSync(resolve(folder, 'route.gpx'), 'utf8');
  expect(parseRouteGpx(original).length).toBeGreaterThan(50);
  expect(JSON.parse(readFileSync(resolve(folder, 'recipe.json'), 'utf8')).name).toBe(
    'Copper Circuit',
  );
  expect(readFileSync(resolve(folder, 'SOURCES.md'), 'utf8')).toContain('Synthetic shared route');
  for (const text of [
    'Laps found: 1',
    'Chosen lap: 1',
    'Length:',
    'Direction:',
    'Height range:',
    'WARNING:',
  ])
    expect(report).toContain(text);
  await expect(runTrace(args, root)).rejects.toThrow('--force');
  expect(readFileSync(resolve(folder, 'route.gpx'), 'utf8')).toBe(original);
  await expect(runTrace([...args, '--force'], root)).resolves.toBeTypeOf('string');
});
it('rejects bad arguments without creating output', async () => {
  const file = fixture();
  for (const args of [
    [],
    ['../escape', '--from', file],
    ['safe'],
    ['safe', '--from', file, '--lap', '1x'],
    ['safe', '--from', file, '--shape', 'oval'],
    ['safe', '--from', file, '--what'],
    ['safe', '--from', file, '--from', file],
  ])
    await expect(runTrace(args, root)).rejects.toThrow();
  expect(existsSync(resolve(root, 'courses-src'))).toBe(false);
});
it('rejects oversized and malformed files before writing', async () => {
  const file = fixture();
  for (const raw of ['<gpx>', ' '.repeat(20_000_001)]) {
    writeFileSync(file, raw);
    await expect(runTrace(['safe', '--from', file], root)).rejects.toThrow();
    expect(existsSync(resolve(root, 'courses-src'))).toBe(false);
  }
});
it('does not follow output symlinks, including with --force', async () => {
  const file = fixture();
  mkdirSync(resolve(root, 'courses-src/safe'), { recursive: true });
  symlinkSync(file, resolve(root, 'courses-src/safe/route.gpx'));
  await expect(runTrace(['safe', '--from', file, '--force'], root)).rejects.toThrow('symbolic');
  expect(readFileSync(file, 'utf8')).toBe(input);
});

it.each(['recipe.json', 'SOURCES.md'])(
  'protects existing %s even without a route',
  async (name) => {
    const file = fixture();
    const folder = resolve(root, 'courses-src/safe');
    mkdirSync(folder, { recursive: true });
    writeFileSync(resolve(folder, name), 'Existing content');
    await expect(runTrace(['safe', '--from', file], root)).rejects.toThrow('--force');
    expect(readFileSync(resolve(folder, name), 'utf8')).toBe('Existing content');
    expect(existsSync(resolve(folder, 'route.gpx'))).toBe(false);
  },
);

it('accepts single mode and signed height offsets and rejects invalid offsets', async () => {
  const file = fixture();
  expect(
    await runTrace(['safe', '--from', file, '--single', '--height-offset', '-12.5'], root),
  ).toContain('Height range: -12.5');
  for (const value of ['NaN', 'Infinity', '12m', '', '1e21'])
    await expect(
      runTrace(['bad', '--from', file, '--height-offset', value], root),
    ).rejects.toThrow();
  await expect(runTrace(['bad', '--from', file, '--single', '--single'], root)).rejects.toThrow();
});

it.each(['recipe.json', 'SOURCES.md'])('writes Prettier-formatted %s', async (name) => {
  await runTrace(
    [
      'synthetic-loop',
      '--from',
      fixture(),
      '--note',
      'Synthetic source\n\n* First source\n* Second source',
    ],
    root,
  );
  const filepath = resolve(root, 'courses-src/synthetic-loop', name);
  const options = await prettier.resolveConfig(filepath);
  expect(options).not.toBeNull();
  expect(await prettier.check(readFileSync(filepath, 'utf8'), { ...options, filepath })).toBe(true);
});

it('snaps to a local map given with --map and reports confidence', async () => {
  const file = fixture();
  const map = resolve(root, 'local.osm');
  writeFileSync(
    map,
    '<osm version="0.6"><node id="1" lat="0.0001" lon="0"/><node id="2" lat="0.0001" lon="0.005"/><way id="7"><nd ref="1"/><nd ref="2"/><tag k="highway" v="residential"/><tag k="name" v="Test Road"/></way></osm>',
  );
  const report = await runTrace(['route-map', '--from', file, '--map', map], root);
  expect(report).toContain('Snapped to mapped roads:');
  expect(report).toContain('Confidence: low');
  await expect(
    runTrace(['route-map2', '--from', file, '--map', resolve(root, 'missing.osm')], root),
  ).rejects.toThrow();
});
