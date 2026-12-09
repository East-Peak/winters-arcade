// Shared by check-size.mjs and check-load.mjs: how big is dist/, and which files does HTML reference.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

/** The size budget from the Slice 1 spec: whole of dist/, gzipped. */
export const LIMIT = 1_500_000;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** Every file under `root` with its raw and gzipped byte size. */
export function measureDist(root = 'dist') {
  const rows = [...walk(root)].map((p) => {
    const buf = readFileSync(p);
    return { file: relative(root, p), raw: buf.length, gz: gzipSync(buf).length };
  });
  return { rows, total: rows.reduce((n, r) => n + r.gz, 0) };
}

/**
 * index.html plus every local file it references directly (scripts, stylesheets, preloads, icons).
 * JS imports (including boot.ts loading the game immediately) are not counted here.
 * External URLs are not dist/ files.
 */
export function initialLoadFiles(root = 'dist') {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u));
  const files = new Set(['index.html']);
  for (const u of refs) {
    const path = resolve(root, '.' + (u.startsWith('/') ? u : '/' + u));
    files.add(relative(resolve(root), path).split('?')[0]);
  }
  return [...files];
}

export function printTable(rows, total, label = 'total gzip') {
  console.log('file'.padEnd(40), 'raw'.padStart(10), 'gzip'.padStart(10));
  for (const r of rows) {
    console.log(r.file.padEnd(40), String(r.raw).padStart(10), String(r.gz).padStart(10));
  }
  console.log(label.padEnd(51), String(total).padStart(10), `/ ${LIMIT}`);
}
