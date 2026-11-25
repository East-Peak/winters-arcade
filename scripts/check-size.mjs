import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { LIMIT, measureDist, printTable } from './lib/size.mjs';

const { rows, total } = measureDist('dist');
printTable(rows, total);

if (total >= LIMIT) {
  console.error(`Size budget exceeded: ${total} >= ${LIMIT}`);
  process.exit(1);
}

// The private prototype ships as one self-contained page: hold it to the same budget.
const ARTIFACT = 'dist-artifact/page.html';
if (!existsSync(ARTIFACT)) {
  console.error(`${ARTIFACT} is missing: run npm run build:artifact`);
  process.exit(1);
}
const artifact = gzipSync(readFileSync(ARTIFACT)).length;
console.log(`single-file artifact gzip ${String(artifact).padStart(40)} / ${LIMIT}`);
if (artifact >= LIMIT) {
  console.error(`Artifact size budget exceeded: ${artifact} >= ${LIMIT}`);
  process.exit(1);
}
