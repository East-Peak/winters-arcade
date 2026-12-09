import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');

/** The file a relative import points at, or null for a package or an asset. */
function resolveImport(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), base]) {
    if (/\.tsx?$/.test(candidate) && existsSync(candidate)) return candidate;
  }
  return null;
}

/** Every source file the browser bundle can reach from `entry`, by static or dynamic import. */
function importClosure(entry: string): Set<string> {
  const seen = new Set<string>();
  const todo = [entry];
  while (todo.length > 0) {
    const file = todo.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolveImport(file, m[1] as string);
      if (next) todo.push(next);
    }
  }
  return seen;
}

describe('the game bundle', () => {
  const reached = [...importClosure(join(SRC, 'boot.ts'))].map((f) => f.slice(SRC.length + 1));

  it('is walked properly: it reaches the game, the sim and the track', () => {
    expect(reached).toEqual(
      expect.arrayContaining(['game/race.ts', 'sim/effort.ts', 'track/query.ts']),
    );
  });

  it('never reaches the goldens or the balance lab', () => {
    expect(reached.filter((f) => f.startsWith('golden/') || f.startsWith('lab/'))).toEqual([]);
  });
});
