// One balance-lab worker thread: loads the lab through its own Vite SSR server, applies the
// run's --set overrides, then plays the jobs the main thread sends it.
import { parentPort, workerData } from 'node:worker_threads';
import { createServer } from 'vite';

const { root, seed, set } = workerData;
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const overrides = await server.ssrLoadModule('/src/lab/overrides.ts');
const plan = await server.ssrLoadModule('/src/lab/plan.ts');
overrides.applyOverrides(set, overrides.realRoots());

parentPort.on('message', (message) => {
  if (message.type === 'stop') {
    void server.close().then(() => process.exit(0));
    return;
  }
  parentPort.postMessage({ index: message.index, records: plan.runJob(message.job, seed) });
});
parentPort.postMessage({ ready: true });
