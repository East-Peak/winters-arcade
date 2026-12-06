// One crossing-study worker thread: rides the jobs the main thread sends it (src/lab/crossingStudy.ts).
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
const study = await server.ssrLoadModule('/src/lab/crossingStudy.ts');
const overrides = await server.ssrLoadModule('/src/lab/overrides.ts');
const roots = overrides.realRoots();

parentPort.on('message', (message) => {
  if (message.type === 'stop') {
    void server.close().then(() => process.exit(0));
    return;
  }
  try {
    parentPort.postMessage({
      index: message.index,
      results: study.rideCrossingJob(message.job, roots),
    });
  } catch (error) {
    parentPort.postMessage({
      index: message.index,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
parentPort.postMessage({ ready: true });
