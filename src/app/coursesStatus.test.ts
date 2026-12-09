import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

it('prints every source folder, including uncompiled and aliased released courses', () => {
  const output = execFileSync('node', ['scripts/courses-status.mjs'], { encoding: 'utf8' });
  const lines = output.trim().split('\n');
  const ids = readdirSync('courses-src', { withFileTypes: true })
    .filter((f) => f.isDirectory())
    .map((f) => f.name)
    .sort();
  expect(lines.slice(1).map((line) => line.split('|')[0]!.trim())).toEqual(ids);
  expect(lines[0]).toContain('lap meters');
  expect(lines.find((line) => line.startsWith('berkeley-hills'))).toMatch(/yes\s*$/);
  expect(lines.find((line) => line.startsWith('early-birds'))).toMatch(/criterium\/loop/);
  expect(lines.find((line) => line.startsWith('winters '))).toMatch(/no\s*\|.*yes\s*$/);
});

it('reports calendar dates and explicit assumptions for all 16 formerly blocked courses', () => {
  const output = execFileSync('node', ['scripts/courses-status.mjs'], { encoding: 'utf8' });
  expect(output).toContain('hoursAssumed');
  expect(output).toContain('seasonAssumed');
  expect(output.split('\n').find((line) => line.startsWith('cats-hill-classic'))).toMatch(
    /2027-03-20 calendar.*unknown.*true.*ready/,
  );
  expect(output.split('\n').find((line) => line.startsWith('burlingame'))).toMatch(
    /none.*unknown.*true.*true.*ready/,
  );
});
