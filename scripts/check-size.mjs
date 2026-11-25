import { LIMIT, measureDist, printTable } from './lib/size.mjs';

const { rows, total } = measureDist('dist');
printTable(rows, total);

if (total >= LIMIT) {
  console.error(`Size budget exceeded: ${total} >= ${LIMIT}`);
  process.exit(1);
}
