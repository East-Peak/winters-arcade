import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('the lab stays a lab', () => {
  const lab = sourceFiles(__dirname).filter((f) => !f.endsWith('hygiene.test.ts'));

  it('draws every random number from a seeded generator', () => {
    const banned = ['Math', 'random'].join('.');
    for (const file of lab) {
      expect(readFileSync(file, 'utf8'), relative(SRC, file)).not.toContain(banned);
    }
  });

  it('never reads the wall clock inside the rules of the lab (timing lives in the script)', () => {
    for (const file of lab) {
      expect(readFileSync(file, 'utf8'), relative(SRC, file)).not.toMatch(
        /Date\.now|performance\.now/,
      );
    }
  });

  it('is imported by nothing outside src/lab, so it cannot reach the browser bundle', () => {
    // src/golden is the lab's other half (test-only goldens built on it); src/golden/bundle.test.ts
    // proves the bundle's real import graph reaches neither.
    const labSide = [__dirname, join(SRC, 'golden')];
    const outside = sourceFiles(SRC).filter((f) => !labSide.some((dir) => f.startsWith(dir)));
    for (const file of outside) {
      expect(readFileSync(file, 'utf8'), relative(SRC, file)).not.toMatch(
        /from\s+['"][^'"]*\/lab(\/|['"])/,
      );
    }
  });
});
