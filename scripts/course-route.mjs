// `npm run course:route <id> [--offline] [--out path]`: recipe -> one elevated lap.
// IO only; request builders, validation and geometry live in src/courseRoute.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const id = args.shift();
let offline = false;
let output;
let invalid = false;
while (args.length) {
  const arg = args.shift();
  if (arg === '--offline') offline = true;
  else if (arg === '--out' && args[0] && !args[0].startsWith('--') && !output)
    output = args.shift();
  else invalid = true;
}
if (!id || !/^[a-z0-9-]+$/.test(id) || invalid) {
  console.error('usage: npm run course:route <id> [--offline] [--out path]');
  process.exit(2);
}
const folder = resolve(root, 'courses-src', id);
const outPath = output ? resolve(output) : resolve(folder, 'route.gpx');
const cacheDir = resolve(folder, 'cache', 'route');
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { createFetcher } = await server.ssrLoadModule('/src/courseSheet/fetchCache.ts');
  const { readCapped } = await server.ssrLoadModule('/src/courseSheet/readCapped.ts');
  const { parseRecipe } = await server.ssrLoadModule('/src/courseRoute/route.ts');
  const { buildRoute, checkUrl } = await server.ssrLoadModule('/src/courseRoute/build.ts');
  const recipe = parseRecipe(JSON.parse(readFileSync(resolve(folder, 'recipe.json'), 'utf8')));
  const fetcher = createFetcher({
    fetchImpl: async (url, init) => {
      checkUrl(url);
      const res = await globalThis.fetch(url, {
        method: init.body === undefined ? 'GET' : 'POST',
        headers:
          init.body === undefined
            ? init.headers
            : {
                ...init.headers,
                'Content-Type': 'application/x-www-form-urlencoded',
              },
        body: init.body,
        // Never follow a redirect outside the allowlist (or forward headers there).
        redirect: 'error',
        signal: globalThis.AbortSignal.timeout(200_000),
      });
      return {
        ok: res.ok,
        status: res.status,
        bytes: () =>
          readCapped(
            res.body,
            init.service === 'router' ? 8_000_000 : 1_000_000,
            res.headers.get('content-length'),
          ),
      };
    },
    cache: {
      read: (key) => {
        const path = resolve(cacheDir, key);
        return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
      },
      write: (key, text) => {
        mkdirSync(cacheDir, { recursive: true });
        writeFileSync(resolve(cacheDir, key), text);
      },
    },
    sleep: (ms) => wait(ms),
    now: () => Date.now(),
    offline,
    userAgent: 'course-sheet/1.0 (offline course build script)',
    pauseMs: { router: 1000, elevation: 1000 },
    retries: 5,
    backoffMs: 5000,
  });
  const result = await buildRoute(recipe, fetcher);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, result.gpx);
  console.log(`wrote ${relative(root, outPath)}`);
  console.log(
    `lap: ${result.miles.toFixed(2)} mi; total climb: ${Math.round(result.climbFt).toLocaleString('en-US')} ft`,
  );
} finally {
  await server.close();
}
