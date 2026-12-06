// The league: scores races for quality, searches the tuning for a fix to a named problem, and
// writes evidence packs for a reviewer and the owner to judge.
//
//   npm run league -- measure [--races N] [--seed N] [--course a,b] [--style a,b] [--set path=value]...
//   npm run league -- search  [--problem id] [--seed N] [--candidates N] [--rungs 16,48,144] [--keep 0.33]
//                             [--finalists N] [--holdout-races N] [--balance-races N | --no-balance] [--knobs path,path]
//                             [--set path=value]... (a tuning every race of the search rides under)
//   both: [--field N] [--laps N] [--workers N (at most 4)] [--out folder]
//   npm run league -- merge <shard folder>... [--out folder]
//
// A problem names its own field, laps and knobs (`--problem winters-pack12` rides 12 riders, 1 lap
// and the chase and bunch-pace knobs); --field, --laps and --knobs override them.
//
// Splitting one search across N machines (each machine, i = 1..N; same flags, same --seed):
//   npm run league -- search --problem winters-pack12 --candidates 48 --shard i/N --out league-out
//   Every shard proposes the same list from the seed and rides every N-th candidate (successive
//   halving and the trim happen inside the shard), then rides the shipped game and its finalists
//   on the same holdout seed. It writes <problem>-seed<S>-...-shard<i>of<N>/ under --out.
//   Copy the N folders to one place and rank their finalists together:
//   npm run league -- merge league-out/*-shard*of<N> --out league-out
//   merge refuses shards that were not the same search, and names any shard that is missing.
//   Without --shard a search rides whole. --shard i/N with N = 1 is the whole search too.
//
// It measures and proposes. It never edits a tuning number and never calls an outside service:
// what it finds is written under the output folder (git-ignored) and nowhere else.
// The logic is TypeScript in src/lab/league (pure, tested); this file is threads, files and the clock.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { clearInterval, setInterval } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const started = performance.now();
const elapsed = () => {
  const s = Math.round((performance.now() - started) / 1000);
  return `${String(Math.floor(s / 60)).padStart(3)}:${String(s % 60).padStart(2, '0')}`;
};
const log = (line) => console.log(`[${elapsed()}] ${line}`);

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

/** A pool of worker threads riding tasks first come, first served. */
function createPool(size) {
  const queue = [];
  const waiting = new Map();
  const idle = [];
  const threads = [];
  let nextId = 0;
  let done = 0;
  let failed = null;
  const pump = () => {
    while (idle.length > 0 && queue.length > 0) {
      const thread = idle.pop();
      const item = queue.shift();
      waiting.set(item.id, item);
      thread.postMessage({ type: 'job', id: item.id, task: item.task });
    }
  };
  const fail = (error) => {
    failed = error;
    for (const item of [...waiting.values(), ...queue]) item.reject(error);
    waiting.clear();
    queue.length = 0;
  };
  for (let i = 0; i < size; i++) {
    const thread = new Worker(new URL('./league-worker.mjs', import.meta.url), {
      workerData: { root },
    });
    thread.on('error', fail);
    thread.on('message', (m) => {
      if (!m.ready) {
        const item = waiting.get(m.id);
        waiting.delete(m.id);
        done++;
        if (m.error) item?.reject(new Error(m.error));
        else item?.resolve(m.result);
      }
      idle.push(thread);
      pump();
    });
    threads.push(thread);
  }
  return {
    run: (task) =>
      new Promise((resolveTask, rejectTask) => {
        if (failed) return rejectTask(failed);
        queue.push({ id: nextId++, task, resolve: resolveTask, reject: rejectTask });
        pump();
      }),
    progress: () => ({ done, queued: queue.length + waiting.size }),
    stop: () => {
      for (const thread of threads) thread.postMessage({ type: 'stop' });
    },
  };
}

let pool = null;
let ticker = null;
try {
  const args = await server.ssrLoadModule('/src/lab/league/args.ts');
  const nightLib = await server.ssrLoadModule('/src/lab/league/night.ts');
  const knobs = await server.ssrLoadModule('/src/lab/league/knobs.ts');
  const overrides = await server.ssrLoadModule('/src/lab/overrides.ts');
  const cli = await server.ssrLoadModule('/src/lab/cli.ts');
  if (process.argv[2] === 'merge') {
    const merge = await server.ssrLoadModule('/src/lab/league/merge.ts');
    const rest = process.argv.slice(3);
    const at = rest.indexOf('--out');
    const out = at >= 0 ? rest.splice(at, 2)[1] : 'league-out';
    if (!out || rest.length === 0)
      throw new Error('merge: give the shard folders, then --out folder');
    const shards = rest.map((dir) => ({
      dir,
      proposal: JSON.parse(readFileSync(join(dir, 'proposal.json'), 'utf8')),
    }));
    const merged = merge.mergeShards(shards);
    const first = shards[0].proposal;
    const folder = resolve(out, `${first.problem}-seed${first.seed}-merged`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'README.md'), merged.text);
    console.log(merged.text);
    log(`wrote README.md to ${folder}`);
    await server.close();
    process.exit(0);
  }
  const options = args.parseLeagueArgs(process.argv.slice(2));
  const roots = overrides.realRoots();
  // An unknown --set path must stop the run before any thread starts.
  if (options.command === 'measure') knobs.withOverrides(options.measure.set, roots, () => null);

  const workers = Math.min(options.workers, availableParallelism());
  pool = createPool(workers);
  ticker = setInterval(() => {
    const { done, queued } = pool.progress();
    log(`  … ${done} jobs ridden, ${queued} waiting`);
  }, 120_000);
  ticker.unref();

  const deps = {
    base: knobs.baseValues(knobs.KNOBS, roots),
    ride: (jobs) => Promise.all(jobs.map((job) => pool.run({ kind: 'league', job }))),
    tell: (job, index) => pool.run({ kind: 'tell', job, index }),
    balance: async (set, races) => {
      log(`balance check (${races} races) under ${set.join(' ')}`);
      const lab = { ...cli.defaultOptions(), only: 'targets', races, check: true, set: [...set] };
      const run = await cli.execute(lab, (jobs) =>
        Promise.all(jobs.map((job) => pool.run({ kind: 'balance', job, seed: lab.seed, set }))),
      );
      return {
        races,
        enforced: run.json.enforced.length,
        misses: run.json.enforcedMisses,
        unmeasured: run.json.enforcedUnmeasured,
      };
    },
    log,
  };

  const sizes = (o) =>
    `${o.field ? `-field${o.field}` : ''}${o.laps ? `-laps${o.laps}` : ''}` +
    (o.shard ? `-shard${o.shard.index}of${o.shard.of}` : '');
  let folder;
  let files;
  if (options.command === 'measure') {
    const run = await nightLib.measure(options.measure, deps);
    console.log(`\n${run.text}`);
    folder = resolve(options.out, `measure-seed${options.measure.seed}${sizes(options.measure)}`);
    files = {
      'league.txt': run.text,
      'league.json': `${JSON.stringify({ options: options.measure, table: run.table, races: run.races }, null, 1)}\n`,
    };
  } else {
    const o = options.night;
    log(`search: ${o.problem}, seed ${o.seed}, ${workers} threads`);
    const run = await nightLib.night(o, deps);
    console.log(`\n${run.files['README.md']}`);
    folder = resolve(options.out, `${o.problem}-seed${o.seed}${sizes(o)}`);
    files = run.files;
  }
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  log(`wrote ${Object.keys(files).join(', ')} to ${folder}`);
  log(`wall-clock ${((performance.now() - started) / 1000).toFixed(0)} s on ${workers} threads`);
  clearInterval(ticker);
  pool.stop();
  await server.close();
  process.exit(0);
} catch (error) {
  console.error(`league: ${error instanceof Error ? error.message : error}`);
  if (ticker) clearInterval(ticker);
  pool?.stop();
  await server.close();
  process.exit(2);
}
