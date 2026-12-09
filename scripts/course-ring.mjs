// IO only; the ring command and index are tested in src/courseRing.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const folder = resolve(root, 'courses-src');
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { runRings } = await server.ssrLoadModule('/src/courseRing/run.ts');
  const { MAX_ROUTE_BYTES } = await server.ssrLoadModule('/src/courseRing/ringFromRoute.ts');
  const lines = await runRings(process.argv.slice(2), {
    ids: () =>
      readdirSync(folder, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name),
    read: (path) => {
      const full = resolve(folder, path);
      if (!existsSync(full)) return undefined;
      if (path.endsWith('.gpx') && statSync(full).size > MAX_ROUTE_BYTES)
        throw new Error(`${path}: route GPX exceeds 8 MB`);
      return readFileSync(full, 'utf8');
    },
    write: (path, text) => {
      const full = resolve(folder, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text);
    },
  });
  for (const line of lines) console.log(line);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await server.close();
}
