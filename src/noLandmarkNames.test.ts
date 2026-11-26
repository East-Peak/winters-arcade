import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The course is data: the game, the screens, the scenery, the sound, the lab and the check
 * scripts ask it for set pieces by kind and occurrence. Nothing there looks a landmark up by
 * its old name. This reads the sources (comments and string literals taken out first, so prose
 * and scenario ids like 'back.summit4' or the lab's 'summit' drop place do not count) and
 * fails on a property access or a destructuring of one of those names.
 */

const NAMES = ['summit', 'feedHandUp', 'feedEnd', 'feedStart', 'landmarks'];
const ROOT = join(__dirname, '..');
const SCANNED = [
  'src/game',
  'src/ui',
  'src/render',
  'src/audio',
  'src/lab',
  'src/golden',
  'scripts',
];
const SCANNED_FILES = ['src/main.ts', 'src/audioPort.ts'];

/** Source with comments, strings and template text blanked, keeping everything else. */
export function code(source: string): string {
  return source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => (m.startsWith('/') ? ' ' : '""'),
  );
}

/** The name lookups in a piece of source: `x.summit`, `x?.feedEnd`, `{ summit } = x`, `({ landmarks })`. */
export function lookups(source: string): string[] {
  const names = NAMES.join('|');
  const found: string[] = [];
  const text = code(source);
  for (const m of text.matchAll(new RegExp(`\\??\\.\\s*(${names})\\b`, 'g'))) found.push(m[0]);
  for (const m of text.matchAll(
    new RegExp(`\\{[^{}]*\\b(${names})\\b[^{}]*\\}\\s*(=[^=>]|\\)|:\\s*[A-Za-z])`, 'g'),
  )) {
    found.push(m[0]);
  }
  return found;
}

function* sources(path: string): Generator<string> {
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) yield* sources(join(path, name));
  } else if (/\.(ts|mjs)$/.test(path) && !/\.(test\.ts|d\.mts)$/.test(path)) {
    yield path;
  }
}

describe('no landmark is looked up by name', () => {
  it('finds a name lookup when there is one', () => {
    expect(lookups('const at = track.landmarks.summit;')).not.toEqual([]);
    expect(lookups('const { feedHandUp, finish } = track.course;')).not.toEqual([]);
    expect(lookups('function f({ feedEnd }: Marks) {}')).not.toEqual([]);
    expect(lookups('f(({ summit }) => summit)')).not.toEqual([]);
    expect(lookups('const e = marks?.feedStart;')).not.toEqual([]);
    expect(lookups('x.\n  summit')).not.toEqual([]);
  });

  it('is not fooled by prose or by scenario ids', () => {
    expect(lookups('// the summit is at track.landmarks.summit')).toEqual([]);
    expect(lookups('/* feedEnd.summit */ const a = 1;')).toEqual([]);
    expect(
      lookups("const id = 'back.summit4'; const k = { key: 'summit', at: 'summit' };"),
    ).toEqual([]);
    expect(lookups('const text = `${a} landmarks.summit`;')).toEqual([]);
    expect(
      lookups('const firstFeedEnd = 3; const komsummit = 1; const o = { summit: 1 };'),
    ).toEqual([]);
  });

  it('holds for every source the course feeds', () => {
    const files = [
      ...SCANNED.map((d) => join(ROOT, d)),
      ...SCANNED_FILES.map((f) => join(ROOT, f)),
    ];
    const hits: string[] = [];
    for (const start of files) {
      for (const path of sources(start)) {
        for (const hit of lookups(readFileSync(path, 'utf8'))) {
          hits.push(`${relative(ROOT, path)}: ${hit.replace(/\s+/g, ' ')}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
