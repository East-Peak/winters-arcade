import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMIT = 1_500_000;
const root = 'dist';

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

const rows = [...walk(root)].map((p) => {
  const buf = readFileSync(p);
  return { file: relative(root, p), raw: buf.length, gz: gzipSync(buf).length };
});
const total = rows.reduce((n, r) => n + r.gz, 0);

console.log('file'.padEnd(40), 'raw'.padStart(10), 'gzip'.padStart(10));
for (const r of rows) {
  console.log(r.file.padEnd(40), String(r.raw).padStart(10), String(r.gz).padStart(10));
}
console.log('total gzip'.padEnd(51), String(total).padStart(10), `/ ${LIMIT}`);

if (total > LIMIT) {
  console.error(`Size budget exceeded: ${total} > ${LIMIT}`);
  process.exit(1);
}
