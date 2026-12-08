// The yellow line, one crossing at a time: how each trip over it ended (busted on sight, close call,
// bust by count, nothing), how long, how far the ref was, and how much of the race the ref is in range.
//   node scripts/crossing-study.mjs [--races N] [--seed N] [--course a,b] [--style a,b]
//     [--field N] [--laps N] [--range 60,50,40,30] [--set path=value]... [--workers N (at most 4)] [--out folder]
// `--range` rides every cell once per `TUNING.centerline.motoRange` listed (default: the shipped one).
// It measures only: nothing here changes a rule. The logic is src/lab/crossingStudy.ts (pure, tested);
// this file is threads, files and the clock. A seed gives the same races on any thread count.
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHUNK = 8;
const MAX_WORKERS = 4;
const started = performance.now();
const log = (line) =>
  console.log(`[${Math.round((performance.now() - started) / 1000)} s] ${line}`);

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const count = (name, fallback, min) => {
  const n = Number(flag(name, fallback));
  if (!Number.isInteger(n) || n < min)
    throw new Error(`${name} needs a whole number, at least ${min}`);
  return n;
};
const races = count('--races', 100, 1);
const seed = count('--seed', 1, 0);
const workers = Math.min(count('--workers', MAX_WORKERS, 1), MAX_WORKERS, availableParallelism());
const field = flag('--field', null) === null ? undefined : count('--field', 0, 2);
const laps = flag('--laps', null) === null ? undefined : count('--laps', 0, 1);
const set = args.flatMap((a, i) => (args[i - 1] === '--set' ? [a] : []));
const ranges = flag('--range', null)?.split(',').map(Number);
if (ranges?.some((r) => !Number.isFinite(r) || r <= 0))
  throw new Error('--range needs positive numbers');
const out = resolve(flag('--out', 'crossing-out'));

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  const study = await server.ssrLoadModule('/src/lab/crossingStudy.ts');
  const { COURSE_IDS, COURSES_WITH_TARGETS } = await server.ssrLoadModule('/src/track/index.ts');
  const { STYLES } = await server.ssrLoadModule('/src/lab/styles.ts');
  const { PERSONAS } = await server.ssrLoadModule('/src/lab/personas.ts');
  const { realRoots } = await server.ssrLoadModule('/src/lab/overrides.ts');
  const { withOverrides } = await server.ssrLoadModule('/src/lab/league/knobs.ts');
  const courses = flag('--course', null)?.split(',') ?? [...COURSES_WITH_TARGETS];
  const styles = flag('--style', null)?.split(',') ?? [...STYLES];
  for (const c of courses) if (!COURSE_IDS.includes(c)) throw new Error(`unknown course "${c}"`);
  for (const s of styles) {
    if (![...STYLES, ...PERSONAS].includes(s)) throw new Error(`unknown style "${s}"`);
  }
  // An unknown --set path must stop the run before any thread starts.
  withOverrides(set, realRoots(), () => null);
  // The range the tables are headed with: the --range list, a --set of it, or the shipped one.
  const own = set.find((s) => s.startsWith('TUNING.centerline.motoRange='));
  const shipped = own ? Number(own.split('=')[1]) : realRoots().TUNING.centerline.motoRange;
  const runs = (ranges ?? [shipped]).map((range) => ({
    range,
    set: ranges ? [...set, `TUNING.centerline.motoRange=${range}`] : set,
  }));

  const jobs = runs.flatMap((run) =>
    courses.flatMap((course) =>
      styles.flatMap((style) => {
        const list = [];
        for (let from = 0; from < races; from += CHUNK) {
          list.push({
            run: run.range,
            job: {
              course,
              style,
              seed,
              from,
              to: Math.min(races, from + CHUNK),
              set: run.set,
              ...(field !== undefined && { field }),
              ...(laps !== undefined && { laps }),
            },
          });
        }
        return list;
      }),
    ),
  );
  log(`${jobs.length} jobs on ${workers} threads`);
  const done = await new Promise((resolveAll, rejectAll) => {
    const results = new Array(jobs.length);
    const pool = [];
    let next = 0;
    let finished = 0;
    const end = (error) => {
      for (const w of pool) w.postMessage({ type: 'stop' });
      if (error) rejectAll(error);
      else resolveAll(results);
    };
    const feed = (w) => {
      if (next < jobs.length) {
        w.postMessage({ type: 'job', index: next, job: jobs[next].job });
        next++;
      }
    };
    for (let i = 0; i < Math.min(workers, jobs.length); i++) {
      const w = new Worker(new URL('./crossing-worker.mjs', import.meta.url), {
        workerData: { root },
      });
      w.on('error', end);
      w.on('message', (m) => {
        if (m.ready) return feed(w);
        if (m.error) return end(new Error(m.error));
        results[m.index] = m.results;
        if (++finished % 20 === 0) log(`  ${finished}/${jobs.length} jobs ridden`);
        if (finished === jobs.length) return end();
        feed(w);
      });
      pool.push(w);
    }
  });

  const head = `${races} races per style per course, seed ${seed}, ${field ?? 'the shipped'} riders, ${laps ?? 'the course’s'} lap(s)${set.length ? `, with ${set.join(' ')}` : ''}`;
  const texts = [head, ''];
  const tables = [];
  for (const run of runs) {
    const results = done.flatMap((r, i) => (jobs[i].run === run.range ? r : []));
    const rows = study.crossingRows(results);
    for (const course of courses) {
      texts.push(study.renderCrossingTable(course, run.range, rows), '');
    }
    tables.push({ motoRange: run.range, rows });
  }
  console.log(`\n${texts.join('\n')}`);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'crossings.txt'), `${texts.join('\n')}\n`);
  writeFileSync(
    join(out, 'crossings.json'),
    `${JSON.stringify({ races, seed, field, laps, set, courses, styles, tables }, null, 1)}\n`,
  );
  log(`wrote crossings.txt and crossings.json to ${out}`);
  log(`wall-clock ${((performance.now() - started) / 1000).toFixed(0)} s on ${workers} threads`);
  await server.close();
  process.exit(0);
} catch (error) {
  console.error(`crossing-study: ${error instanceof Error ? error.message : error}`);
  await server.close();
  process.exit(2);
}
