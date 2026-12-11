// Loads TypeScript modules (some with extensionless imports) through vite's transpiling loader.
// No build and no browser. Close the returned server when done.
import { createServer } from 'vite';
import { root } from '../course-manifest.mjs';
export async function loadModules(paths) {
  const server = await createServer({
    configFile: false,
    root,
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const modules = await Promise.all(paths.map((p) => server.ssrLoadModule(p)));
  return { modules, close: () => server.close() };
}
