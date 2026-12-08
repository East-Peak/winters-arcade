// Riding-style exploit probes: `npm run styles -- [--races N] [--seed N] [--course slice|winters]
//   [--style a,b] [--set path=value]... [--workers N]`. Plays each style (src/lab/styles.ts) over many seeds on each
// course, against the normal field, through the real sim, and prints one table per course:
// win rate, mean place, busts, disqualifications, time over the line and in the wind.
// It measures only; nothing here changes a rule. Races are the balance lab's own jobs, run on
// the balance lab's worker, so a seed gives the same race on any thread count.
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHUNK = 10;

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const races = Number(flag('--races', '100'));
const seed = Number(flag('--seed', '1'));
// `--set GAME.moto.radioRate=0` and the like, as the balance lab takes them (applied in every worker).
const set = args.flatMap((a, i) => (args[i - 1] === '--set' ? [a] : []));
const workers = Math.min(Number(flag('--workers', '4')) || 4, availableParallelism());

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { STYLES, styleRows, renderStyleTable } = await server.ssrLoadModule('/src/lab/styles.ts');
  const { COURSE_IDS, COURSES_WITH_TARGETS } = await server.ssrLoadModule('/src/track/index.ts');
  if (!Number.isInteger(races) || races < 1) throw new Error('--races needs a positive integer');
  const courses = flag('--course', null)?.split(',') ?? [...COURSES_WITH_TARGETS];
  const styles = flag('--style', null)?.split(',') ?? [...STYLES];
  for (const c of courses) if (!COURSE_IDS.includes(c)) throw new Error(`unknown course "${c}"`);
  for (const s of styles) if (!STYLES.includes(s)) throw new Error(`unknown style "${s}"`);

  const jobs = courses.flatMap((course) =>
    styles.flatMap((persona) => {
      const out = [];
      for (let from = 0; from < races; from += CHUNK) {
        out.push({ course, persona, from, to: Math.min(races, from + CHUNK) });
      }
      return out;
    }),
  );
  const results = await new Promise((resolveAll, rejectAll) => {
    const out = new Array(jobs.length);
    const pool = [];
    let next = 0;
    let done = 0;
    const finish = (error) => {
      for (const w of pool) w.postMessage({ type: 'stop' });
      if (error) rejectAll(error);
      else resolveAll(out);
    };
    const feed = (w) => {
      if (next < jobs.length) {
        w.postMessage({ type: 'job', index: next, job: jobs[next] });
        next++;
      }
    };
    for (let i = 0; i < Math.min(workers, jobs.length); i++) {
      const w = new Worker(new URL('./balance-worker.mjs', import.meta.url), {
        workerData: { root, seed, set },
      });
      w.on('error', finish);
      w.on('message', (m) => {
        if (m.ready) return feed(w);
        out[m.index] = m.records;
        if (++done === jobs.length) return finish();
        feed(w);
      });
      pool.push(w);
    }
  });

  console.log(`${races} races per style per course, seed ${seed}, the normal field\n`);
  for (const course of courses) {
    const records = results.flatMap((r, i) => (jobs[i].course === course ? r : []));
    console.log(renderStyleTable(course, styleRows(records)));
    console.log('');
  }
  await server.close();
  process.exit(0);
} catch (error) {
  console.error(`styles: ${error instanceof Error ? error.message : error}`);
  await server.close();
  process.exit(2);
}
