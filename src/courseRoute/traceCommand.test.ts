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
it('writes all three files, reports results, refuses overwrite, and accepts --force', () => {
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
  const report = runTrace(args, root);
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
  expect(() => runTrace(args, root)).toThrow('--force');
  expect(readFileSync(resolve(folder, 'route.gpx'), 'utf8')).toBe(original);
  expect(() => runTrace([...args, '--force'], root)).not.toThrow();
});
it('rejects bad arguments without creating output', () => {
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
    expect(() => runTrace(args, root)).toThrow();
  expect(existsSync(resolve(root, 'courses-src'))).toBe(false);
});
it('rejects oversized and malformed files before writing', () => {
  const file = fixture();
  for (const raw of ['<gpx>', ' '.repeat(20_000_001)]) {
    writeFileSync(file, raw);
    expect(() => runTrace(['safe', '--from', file], root)).toThrow();
    expect(existsSync(resolve(root, 'courses-src'))).toBe(false);
  }
});
it('does not follow output symlinks, including with --force', () => {
  const file = fixture();
  mkdirSync(resolve(root, 'courses-src/safe'), { recursive: true });
  symlinkSync(file, resolve(root, 'courses-src/safe/route.gpx'));
  expect(() => runTrace(['safe', '--from', file, '--force'], root)).toThrow('symbolic');
  expect(readFileSync(file, 'utf8')).toBe(input);
});

it.each(['recipe.json', 'SOURCES.md'])('protects existing %s even without a route', (name) => {
  const file = fixture();
  const folder = resolve(root, 'courses-src/safe');
  mkdirSync(folder, { recursive: true });
  writeFileSync(resolve(folder, name), 'Existing content');
  expect(() => runTrace(['safe', '--from', file], root)).toThrow('--force');
  expect(readFileSync(resolve(folder, name), 'utf8')).toBe('Existing content');
  expect(existsSync(resolve(folder, 'route.gpx'))).toBe(false);
});

it('accepts single mode and signed height offsets and rejects invalid offsets', () => {
  const file = fixture();
  expect(
    runTrace(['safe', '--from', file, '--single', '--height-offset', '-12.5'], root),
  ).toContain('Height range: -12.5');
  for (const value of ['NaN', 'Infinity', '12m', '', '1e21'])
    expect(() => runTrace(['bad', '--from', file, '--height-offset', value], root)).toThrow();
  expect(() => runTrace(['bad', '--from', file, '--single', '--single'], root)).toThrow();
});
