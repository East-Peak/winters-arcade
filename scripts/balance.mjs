// The balance lab: `npm run balance -- [--races N] [--seed N] [--only targets|personas|scenarios]
//   [--persona a,b] [--set path=value]... [--json file] [--raw] [--check] [--workers N]`.
// The lab itself is TypeScript in src/lab (pure, tested); this loads it through Vite's SSR
// loader, since src imports are extensionless, and farms the races out to worker threads.
// Every race depends only on (seed, race index), so the result is the same on any thread count.
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_WORKERS = 8;
const started = performance.now();

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

function fail(error) {
  console.error(`balance: ${error instanceof Error ? error.message : error}`);
  return server.close().then(() => process.exit(2));
}

try {
  const cli = await server.ssrLoadModule('/src/lab/cli.ts');
  const overrides = await server.ssrLoadModule('/src/lab/overrides.ts');
  const options = cli.parseArgs(process.argv.slice(2));
  // Apply here first: an unknown --set path must stop the run before any thread starts.
  overrides.applyOverrides(options.set, overrides.realRoots());

  const wanted =
    options.workers > 0 ? options.workers : Math.min(MAX_WORKERS, availableParallelism());
  const workers = Math.min(wanted, MAX_WORKERS);

  /** Plays the jobs on `workers` threads; results come back in job order. */
  const threadRunner = (jobs) =>
    new Promise((resolveAll, rejectAll) => {
      const results = new Array(jobs.length);
      let next = 0;
      let done = 0;
      const pool = [];
      const finish = (error) => {
        for (const w of pool) w.postMessage({ type: 'stop' });
        if (error) rejectAll(error);
        else resolveAll(results);
      };
      const feed = (w) => {
        if (next < jobs.length) {
          w.postMessage({ type: 'job', index: next, job: jobs[next] });
          next++;
        }
      };
      for (let i = 0; i < Math.min(workers, jobs.length); i++) {
        const w = new Worker(new URL('./balance-worker.mjs', import.meta.url), {
          workerData: { root, seed: options.seed, set: options.set },
        });
        w.on('error', finish);
        w.on('message', (m) => {
          if (m.ready) return feed(w);
          results[m.index] = m.records;
          if (++done === jobs.length) return finish();
          feed(w);
        });
        pool.push(w);
      }
      if (jobs.length === 0) finish();
    });

  const runner = workers <= 1 ? cli.inlineRunner(options) : threadRunner;
  const timing = () => {
    const seconds = (performance.now() - started) / 1000;
    return `wall-clock ${seconds.toFixed(1)} s on ${workers <= 1 ? '1 thread (in-process)' : `${workers} worker threads`}`;
  };
  const run = await cli.execute(options, runner, timing);

  console.log(run.text);
  if (options.json) {
    mkdirSync(dirname(resolve(options.json)), { recursive: true });
    writeFileSync(resolve(options.json), `${JSON.stringify(run.json, null, 1)}\n`);
    console.log(`wrote ${options.json}`);
  }
  await server.close();
  process.exit(run.exitCode);
} catch (error) {
  await fail(error);
}
