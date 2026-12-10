// Shared by check-size.mjs and check-load.mjs: how big is dist/, and which files does HTML reference.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { URL } from 'node:url';

/** Browser cold menu + first-picker download budget, gzipped.
 * The legacy single-file/prototype check-size command still applies this cap to whole dist. */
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

/** Count actual cold-page requests, including dynamic imports and JS-loaded assets.
 * External services are reported separately; an unknown local file fails closed. */
export function requestedDistSize(rows, urls, base) {
  const origin = new URL(base).origin;
  const sizes = new Map(rows.map((row) => [row.file, row.gz]));
  const files = new Set();
  for (const address of urls) {
    const url = new URL(address, base);
    // Generated audio worklets have a same-origin blob URL but download no new bytes.
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) continue;
    const file = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html';
    if (!sizes.has(file)) throw new Error(`Unaccounted local download: ${file}`);
    files.add(file);
  }
  return { total: [...files].reduce((n, file) => n + sizes.get(file), 0), files: [...files] };
}

/** Vite serves analytics through middleware, outside dist (see localCounterStandIn).
 * Count its actual response; every other same-origin request must resolve to a dist file. */
export async function serverResponseSize(response, base) {
  const url = new URL(response.url());
  if (url.origin !== new URL(base).origin || url.pathname !== '/_vercel/insights/script.js')
    return null;
  if (response.status() !== 200)
    throw new Error(`Analytics stand-in returned ${response.status()}`);
  return { file: url.pathname.slice(1), gz: gzipSync(await response.body()).length };
}
