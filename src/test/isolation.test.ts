import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** src/test holds what only tests use (the slice's marks by their old names, a synthetic loop). */
function* sources(path: string): Generator<string> {
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) yield* sources(join(path, name));
  } else if (/\.ts$/.test(path) && !/\.test\.ts$/.test(path)) {
    yield path;
  }
}

describe('src/test', () => {
  it('is imported by tests only, never by the game', () => {
    const src = join(__dirname, '..');
    const offenders: string[] = [];
    for (const path of sources(src)) {
      if (path.startsWith(join(src, 'test'))) continue;
      if (/from '[./]+\/test\//.test(readFileSync(path, 'utf8')))
        offenders.push(relative(src, path));
    }
    expect(offenders).toEqual([]);
  });
});
