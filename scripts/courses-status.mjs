// Read-only inventory. Lap meters are compiled game meters, not surveyed road distance.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { RELEASED_COURSE_IDS } from '../src/track/courses/released.ts';

const root = fileURLToPath(new URL('../courses-src/', import.meta.url));
const read = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined);
const rows = [
  ['course', 'compiled?', 'kind/shape', 'lap meters', 'sectors', 'sheet', 'look', 'released?'],
];
for (const folder of readdirSync(root, { withFileTypes: true })
  .filter((f) => f.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name))) {
  const id = folder.name;
  const dir = `${root}/${id}`;
  const game = read(`${dir}/out/game.json`);
  const course = read(`${dir}/course.json`);
  const compiled = game && existsSync(`${dir}/out/road.json`);
  const kind = game?.kind ?? course?.kind ?? (course ? 'road' : '?');
  const shape = game?.shape ?? course?.shape ?? (course ? 'loop' : '?');
  rows.push([
    id,
    compiled ? 'yes' : 'no',
    `${kind}/${shape}`,
    game?.sectors?.at(-1)?.gameEnd?.toString() ?? '-',
    game?.sectors?.length?.toString() ?? '-',
    existsSync(`${dir}/out/sheet.json`) ? 'yes' : 'no',
    existsSync(`${dir}/out/look.json`) ? 'yes' : 'no',
    RELEASED_COURSE_IDS.includes(id === 'berkeley-hills' ? 'berkeley' : id) ? 'yes' : 'no',
  ]);
}
const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => row[i].length)));
for (const row of rows)
  console.log(
    row
      .map((cell, i) => cell.padEnd(widths[i]))
      .join(' | ')
      .trimEnd(),
  );
