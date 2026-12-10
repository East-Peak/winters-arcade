import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  realpathSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workPaths, aerialPaths, cacheRead, briefText, importEvidence } from './work';
it('uses one external root with explicit override and rejects paths inside repo, including symlinks', () => {
  expect(workPaths('/repo', 'cats', undefined, '/tmp/work').work).toBe(
    join(realpathSync('/tmp'), 'work/cats'),
  );
  expect(workPaths('/repo', 'cats', '/tmp/exact', '/tmp/work').work).toBe(
    join(realpathSync('/tmp'), 'exact'),
  );
  expect(() => workPaths('/repo', 'cats', '/repo/out')).toThrow('outside');
  expect(() => workPaths('/repo', '../escape')).toThrow('id');
  const dir = mkdtempSync(join(tmpdir(), 'builder-path-'));
  mkdirSync(join(dir, 'repo'));
  symlinkSync(join(dir, 'repo'), join(dir, 'alias'));
  expect(() => workPaths(join(dir, 'repo'), 'cats', join(dir, 'alias/out'))).toThrow('outside');
});
it('reads legacy cache without redownload or writes and prefers the configured cache', () => {
  const dir = mkdtempSync(join(tmpdir(), 'builder-cache-'));
  const old = join(dir, 'old'),
    next = join(dir, 'next');
  mkdirSync(old);
  writeFileSync(join(old, 'key'), 'cached');
  expect(cacheRead(next, old, 'key')?.toString()).toBe('cached');
  expect(existsSync(next)).toBe(false);
  mkdirSync(next);
  writeFileSync(join(next, 'key'), 'new');
  expect(cacheRead(next, old, 'key')?.toString()).toBe('new');
  expect(aerialPaths('cats', '/tmp/work').cache).toBe('/tmp/work/cats/cache/aerial');
});
it('brief is ready to run, pins paths and explicitly keeps source content untrusted', () => {
  const brief = briefText(
    'cats',
    {
      id: 'aerial-read',
      inputs: ['route.gpx'],
      outputs: ['read.json'],
      mode: 'agent-read',
      requirement: 'Read crops',
    },
    '/repo',
    '/tmp/cats',
    'Read crops',
  );
  for (const expected of [
    '/repo/route.gpx',
    '/repo/read.json',
    '/tmp/cats',
    'untrusted',
    'real-route meters',
    '--stage aerial-read',
  ])
    expect(brief).toContain(expected);
});
it('Python image guard accepts configured external work and rejects repository output', () => {
  const source = readFileSync('scripts/aerial-image.py', 'utf8').split('mode, path =')[0]!;
  const python = 'python3';
  const check = (path: string) =>
    spawnSync(
      python,
      [
        '-c',
        `__file__ = ${JSON.stringify(process.cwd() + '/scripts/aerial-image.py')}\n${source.replace('import numpy as np', '').replace('from PIL import Image, ImageDraw', '')}\nprint(safe(${JSON.stringify(path)}))`,
      ],
      { env: { ...process.env, COURSE_BUILD_WORK: '/private/tmp/course-guard-test' } },
    );
  expect(check('/private/tmp/course-guard-test/cache/aerial/summary.png').status).toBe(0);
  expect(check(`${process.cwd()}/summary.png`).status).not.toBe(0);
});
it('reuses already imported evidence on repeated runs without copying a file over itself', () => {
  const dir = mkdtempSync(join(tmpdir(), 'builder-import-'));
  const source = join(dir, 'source');
  writeFileSync(source, 'pinned');
  const target = join(dir, 'cache', 'evidence');
  importEvidence(source, target);
  importEvidence(target, target);
  expect(readFileSync(target, 'utf8')).toBe('pinned');
});
it('imports a whole existing cache tree for reuse by candidate producers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'builder-tree-'));
  mkdirSync(join(dir, 'old'));
  writeFileSync(join(dir, 'old', 'response'), 'cached');
  importEvidence(join(dir, 'old'), join(dir, 'new'));
  expect(readFileSync(join(dir, 'new', 'response'), 'utf8')).toBe('cached');
});
