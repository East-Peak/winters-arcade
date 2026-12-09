// Print portable osmium boxes only. Redirect stdout on the orchestrating machine.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { createExtractCourse } = await server.ssrLoadModule('/src/courseSheet/extract.ts');
  const { mapBounds } = await server.ssrLoadModule('/src/courseSheet/localMap.ts');
  for (const id of readdirSync(resolve(root, 'courses-src')).sort()) {
    const folder = resolve(root, 'courses-src', id);
    if (
      !existsSync(resolve(folder, 'out/game.json')) ||
      !existsSync(resolve(folder, 'out/road.json'))
    )
      continue;
    const course = JSON.parse(readFileSync(resolve(folder, 'course.json'), 'utf8'));
    const route = resolve(folder, course.route.file);
    if (relative(root, route).startsWith('..') || !route.endsWith('.gpx'))
      throw new Error(`${id}: route must be a GPX inside the repo`);
    const box = mapBounds(createExtractCourse(id, readFileSync(route, 'utf8'), course.route.track));
    console.log(`${id} ${box.join(',')}`);
  }
} finally {
  await server.close();
}
