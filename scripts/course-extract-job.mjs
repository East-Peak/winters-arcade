// Write a portable extraction job without making network requests or building the app.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt < 0 ? undefined : args[outAt + 1];
const ids = args.filter((_a, i) => i !== outAt && i !== outAt + 1);
if (
  !out ||
  out.startsWith('--') ||
  !ids.length ||
  ids.some((id) => !/^[a-z0-9-]+$/.test(id)) ||
  new Set(ids).size !== ids.length
) {
  throw new Error('usage: npm run course:extract-job <id> [<id>...] --out job.json');
}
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
  const courses = ids.map((id) => {
    const folder = resolve(root, 'courses-src', id);
    const course = JSON.parse(readFileSync(resolve(folder, 'course.json'), 'utf8'));
    const route = resolve(folder, course.route.file);
    if (relative(root, route).startsWith('..') || !route.endsWith('.gpx'))
      throw new Error('Route must be a GPX inside the repo');
    return createExtractCourse(id, readFileSync(route, 'utf8'), course.route.track);
  });
  writeFileSync(resolve(out), `${JSON.stringify({ schema: 1, courses }, null, 2)}\n`);
} finally {
  await server.close();
}
