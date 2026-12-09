import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { courseDefinition } from './track';

/*
 * The course is data: the game, the screens, the scenery, the sound, the lab and the check
 * scripts ask it for set pieces by kind and occurrence. Nothing there looks a landmark up by
 * its old name. This reads the sources and fails on every way such a lookup can be written:
 * property access or destructuring of an old name; bracket access by one; an id, name or
 * occurrence compared to one of the course's own strings (`p.id === 'summit'`,
 * `sectorAt(t, s).name === 'descent'`); a template that interpolates one; a regex literal
 * that reads one out of a source file. Prose in comments, and scenario ids such as
 * 'back.summit4' or the lab's 'summit' drop place, do not count.
 */

const NAMES = ['summit', 'feedHandUp', 'feedEnd', 'feedStart', 'landmarks'];
/** What a course calls its set pieces and sectors: comparing an id or a name to one is a lookup. */
const COURSE_STRINGS = [
  ...NAMES,
  ...courseDefinition('slice').pieces.map((p) => p.id),
  ...courseDefinition('slice').sectors.map((s) => s.name),
];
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
const SCANNED_FILES = ['src/boot.ts', 'src/main.ts', 'src/audioPort.ts'];

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alt = (words: readonly string[]): string => words.map(escape).join('|');

interface Scanned {
  /** Comments, string text and regex bodies blanked. Template `${…}` bodies stay, as code. */
  readonly code: string;
  /** Comments blanked only: string and regex literals as written. */
  readonly literals: string;
  /** The source of every regex literal. */
  readonly regexes: readonly string[];
}

/** A small scanner: just enough JavaScript to tell comments, strings, templates and regexes from code. */
export function scan(source: string): Scanned {
  let code = '';
  let literals = '';
  const regexes: string[] = [];
  let prev = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i] as string;
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      code += ' ';
      literals += ' ';
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 2;
      code += ' ';
      literals += ' ';
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < source.length && source[j] !== c && source[j] !== '\n') {
        j += source[j] === '\\' ? 2 : 1;
      }
      literals += source.slice(i, j + 1);
      code += '""';
      i = j + 1;
      prev = '"';
    } else if (c === '`') {
      let j = i + 1;
      let expressions = '';
      while (j < source.length && source[j] !== '`') {
        if (source[j] === '\\') {
          j += 2;
        } else if (source[j] === '$' && source[j + 1] === '{') {
          let depth = 1;
          let k = j + 2;
          while (k < source.length && depth > 0) {
            if (source[k] === '{') depth++;
            else if (source[k] === '}') depth--;
            k++;
          }
          expressions += ` ${source.slice(j + 2, k - 1)} `;
          j = k;
        } else {
          j++;
        }
      }
      literals += source.slice(i, j + 1);
      code += `"" ${expressions}`;
      i = j + 1;
      prev = '"';
    } else if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) {
      let j = i + 1;
      let inClass = false;
      while (j < source.length && (source[j] !== '/' || inClass) && source[j] !== '\n') {
        if (source[j] === '\\') j++;
        else if (source[j] === '[') inClass = true;
        else if (source[j] === ']') inClass = false;
        j++;
      }
      regexes.push(source.slice(i + 1, j));
      while (/[a-z]/.test(source[j + 1] ?? '')) j++;
      literals += source.slice(i, j + 1);
      code += '/ /';
      i = j + 1;
      prev = '/';
    } else {
      code += c;
      literals += c;
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  return { code, literals, regexes };
}

/** The name lookups in a piece of source, by every route the course's names could be asked for. */
export function lookups(source: string): string[] {
  const { code, literals, regexes } = scan(source);
  const found: string[] = [];
  const names = alt(NAMES);
  const strings = alt(COURSE_STRINGS);
  const hit = (text: string, pattern: string): void => {
    for (const m of text.matchAll(new RegExp(pattern, 'g'))) found.push(m[0]);
  };
  // x.summit, x?.feedEnd
  hit(code, `\\??\\.\\s*(?:${names})\\b`);
  // const { summit } = x;  f({ feedEnd }: Marks);  ({ landmarks }) =>
  hit(code, `\\{[^{}]*\\b(?:${names})\\b[^{}]*\\}\\s*(?:=[^=>]|\\)|:\\s*[A-Za-z])`);
  // marks['summit']
  hit(literals, `\\[\\s*(['"\`])(?:${strings})\\1\\s*\\]`);
  // p.id === 'summit', sectorAt(t, s).name === 'descent', and the other way round
  hit(literals, `\\.(?:id|name|occurrence)\\s*[!=]==?\\s*(['"\`])(?:${strings})\\1`);
  hit(literals, `(['"\`])(?:${strings})\\1\\s*[!=]==?\\s*[\\w$.?]+\\.(?:id|name|occurrence)\\b`);
  // /summit:\s*(\d+)/ pulling a name out of a source file
  for (const re of regexes) hit(re, `\\b(?:${names})\\b`);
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
  it('finds a name lookup however it is written', () => {
    const evasions = [
      'const at = track.landmarks.summit;',
      'const { feedHandUp, finish } = track.course;',
      'function f({ feedEnd }: Marks) {}',
      'f(({ summit }) => summit)',
      'const e = marks?.feedStart;',
      'x.\n  summit',
      "const k = marks['summit'];",
      'const k = marks["feedEnd"];',
      'const t = `${marks.summit} m`;',
      "const top = pieces.find((p) => p.id === 'summit');",
      "if (sectorAt(track, s).name === 'descent') lift();",
      "if ('kite' !== o.occurrence) return;",
      'const n = Number(/summit:\\s*(\\d+)/.exec(text)?.[1]);',
    ];
    for (const source of evasions) expect(lookups(source), source).not.toEqual([]);
  });

  it('is not fooled by prose, scenario ids or ordinary strings', () => {
    const fine = [
      '// the summit is at track.landmarks.summit',
      '/* feedEnd.summit */ const a = 1;',
      "const id = 'back.summit4'; const k = { key: 'summit', at: 'summit' };",
      "const drop = at === 'summit' ? 1 : 2;",
      'const text = `${a} landmarks.summit`;',
      'const firstFeedEnd = 3; const komsummit = 1; const o = { summit: 1 };',
      "if (persona.id === 'competent') go();",
      'const share = 1 / 2; const half = total / 2 + x[0];',
      'const re = /^(KOM|FINISH) \\d+ m/;',
    ];
    for (const source of fine) expect(lookups(source), source).toEqual([]);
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
