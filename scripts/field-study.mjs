// Bigger fields in the numbers: one persona rides races at each field size and the table says how the
// racing differs (bunch size, groups on the road, gaps at the line). It measures only: nothing is tuned
// from it, and balance has not been run on the bigger fields. The study is src/lab/fieldStudy.ts.
// usage: node scripts/field-study.mjs [--course winters] [--fields 6,12,20] [--races 20] [--persona competent]
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const course = arg('course', 'winters');
const fields = arg('fields', '6,12,20').split(',').map(Number);
const races = Number(arg('races', 20));
const persona = arg('persona', 'competent');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { studyField } = await server.ssrLoadModule('/src/lab/fieldStudy.ts');
  const seeds = Array.from({ length: races }, (_, i) => i + 1);
  const rows = fields.map((field) => studyField({ course, field, seeds, persona }));
  const f = (n, digits = 1) => n.toFixed(digits);
  console.log(`${course}, ${persona}, ${races} races at each size`);
  const lines = [
    ['riders', (r) => String(r.field)],
    ['races the player finished', (r) => `${r.finished}/${r.races}`],
    ['biggest group, mean riders', (r) => f(r.meanBunch)],
    ['  as a share of the field', (r) => `${f((100 * r.meanBunch) / r.field, 0)}%`],
    ['groups on the road, mean', (r) => f(r.meanGroups)],
    ["the player's group, mean riders", (r) => f(r.meanPlayerGroup)],
    ['first to last on the road, mean s', (r) => f(r.meanSpreadSeconds)],
    ['player in the front half, share of race', (r) => `${f(100 * r.frontHalfShare, 0)}%`],
    ["player's place, mean", (r) => f(r.meanPlayerPlace)],
    ['player wins', (r) => `${r.playerWins}/${r.races}`],
    ['winning margin, mean s', (r) => f(r.meanMargin, 2)],
    ['home within 2 s of the winner, mean riders', (r) => f(r.meanSprint)],
    ['winner to last, mean s', (r) => f(r.meanLastGap)],
  ];
  for (const [label, cell] of lines) {
    console.log(`${label.padEnd(44)}${rows.map((r) => cell(r).padStart(9)).join('')}`);
  }
} finally {
  await server.close();
}
