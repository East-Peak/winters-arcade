import { expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const cli = (...args: string[]) =>
  execFileSync(process.execPath, ['scripts/course.mjs', ...args], { encoding: 'utf8' });
it('dry-run is read-only and scoped, status names all 36, invalid selectors fail', () => {
  const work = join(mkdtempSync(join(tmpdir(), 'builder-cli-')), 'untouched');
  const before = readFileSync('courses-src/cats-hill-classic/out/game.json');
  const output = cli('cats-hill-classic', '--stage', 'geometry', '--dry-run', '--work-dir', work);
  expect(output).toContain('geometry');
  expect(output).toContain('DRY RUN');
  expect(existsSync(work)).toBe(false);
  expect(readFileSync('courses-src/cats-hill-classic/out/game.json').equals(before)).toBe(true);
  const status = cli('--status');
  expect(status.match(/^Course:/gm)).toHaveLength(36);
  for (const args of [
    ['../bad'],
    ['cats-hill-classic', '--stage', 'bad'],
    ['--work-dir'],
    ['--unknown'],
  ]) {
    expect(spawnSync(process.execPath, ['scripts/course.mjs', ...args]).status).not.toBe(0);
  }
}, 20000);
it('original manifests hash the newly shared cache policy used by their producers', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import {courseStages} from './scripts/course-manifest.mjs'; console.log(JSON.stringify(courseStages('early-birds')));",
    ],
    { encoding: 'utf8' },
  );
  const stages = JSON.parse(output) as { id: string; inputs: string[] }[];
  for (const id of ['sheet', 'aerial-width'])
    expect(stages.find((s) => s.id === id)?.inputs).toContain('src/courseBuilder/cache.ts');
  expect(stages.find((s) => s.id === 'aerial-width')?.inputs).toContain(
    'src/courseBuilder/work.ts',
  );
});
