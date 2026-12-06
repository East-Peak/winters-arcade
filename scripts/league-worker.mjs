// One league worker thread: loads the lab through its own Vite SSR server and rides the jobs the
// main thread sends it. Every job carries its own tuning (`set`), applied for that job only and
// put back after, so one thread can ride candidate after candidate.
import { parentPort, workerData } from 'node:worker_threads';
import { createServer } from 'vite';

const server = await createServer({
  root: workerData.root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const overrides = await server.ssrLoadModule('/src/lab/overrides.ts');
const plan = await server.ssrLoadModule('/src/lab/plan.ts');
const knobs = await server.ssrLoadModule('/src/lab/league/knobs.ts');
const run = await server.ssrLoadModule('/src/lab/league/run.ts');
const roots = overrides.realRoots();

function ride(task) {
  switch (task.kind) {
    case 'league':
      return run.runLeagueJob(task.job, roots);
    case 'tell':
      return run.tellRace(task.job, task.index, roots);
    case 'balance':
      return knobs.withOverrides(task.set, roots, () => plan.runJob(task.job, task.seed));
    default:
      throw new Error(`league worker: unknown task "${task.kind}"`);
  }
}

parentPort.on('message', (message) => {
  if (message.type === 'stop') {
    void server.close().then(() => process.exit(0));
    return;
  }
  try {
    parentPort.postMessage({ id: message.id, result: ride(message.task) });
  } catch (error) {
    parentPort.postMessage({
      id: message.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
parentPort.postMessage({ ready: true });
