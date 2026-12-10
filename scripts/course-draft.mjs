// Course draft compiler, command line: `npm run course:draft <id>`.
// Reads courses-src/<id>/course.json and its route, writes courses-src/<id>/out/. All the work is
// in src/courseDraft (pure, tested); this file only reads, hashes and writes files. The same
// inputs give the same bytes. The route file is data: it is parsed, never run.
import { recordGeneratedStage } from './course-manifest.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2];
if (!id || !/^[a-z0-9-]+$/.test(id)) {
  console.error('usage: npm run course:draft <course id>   (a folder of courses-src)');
  process.exit(2);
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const inside = (path) => {
  if (relative(root, path).startsWith('..')) throw new Error(`${path} is outside the repo`);
  return path;
};

const folder = resolve(root, 'courses-src', id);
const courseBytes = readFileSync(resolve(folder, 'course.json'));
const courseJson = JSON.parse(courseBytes.toString('utf8'));
const routePath = inside(resolve(folder, courseJson.route.file));
const routeBytes = readFileSync(routePath);
const route = routePath.endsWith('.gpx')
  ? { kind: 'gpx', text: routeBytes.toString('utf8') }
  : { kind: 'road', road: JSON.parse(routeBytes.toString('utf8')) };

// Winters is the baseline: the report card sits beside what Winters ships.
const baseline = {
  name: 'Winters (as shipped)',
  courseJson: JSON.parse(readFileSync(resolve(root, 'courses-src/winters/course.json'), 'utf8')),
  road: JSON.parse(readFileSync(resolve(root, 'src/data/course-profile.json'), 'utf8')),
};

const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { runDraft } = await server.ssrLoadModule('/src/courseDraft/run.ts');
  const files = runDraft({
    courseJson,
    route,
    baseline,
    hashes: { route: sha256(routeBytes), course: sha256(courseBytes) },
  });
  const out = resolve(folder, 'out');
  mkdirSync(out, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(resolve(out, name), text);
    console.log(`wrote ${relative(root, resolve(out, name))} (${Buffer.byteLength(text)} bytes)`);
  }
  await recordGeneratedStage(id, 'geometry');
} finally {
  await server.close();
}
