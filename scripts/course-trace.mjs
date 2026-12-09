// Local GPX import only. The middleware loader transpiles TS without a build or browser.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'silent',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { runTrace } = await server.ssrLoadModule('/src/courseRoute/traceCommand.ts');
  console.log(await runTrace(process.argv.slice(2), root));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'course trace failed');
  process.exitCode = 1;
} finally {
  await server.close();
}
