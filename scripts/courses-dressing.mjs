// Compile only render dressing. No geometry, race definitions, or raw sources are written.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import { format } from 'prettier';
import { recordGeneratedStage } from './course-manifest.mjs';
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
  const { catsHillSource, lapReferenceSha256 } = await server.ssrLoadModule(
    '/src/render/dressing/catsHill.ts',
  );
  const { compileDressing } = await server.ssrLoadModule('/src/render/dressing/compile.ts');
  const { lintLapSheet } = await server.ssrLoadModule('/src/render/dressing/evidence.ts');
  const { catsHillFacts } = await server.ssrLoadModule('/src/render/dressing/catsHillFacts.ts');
  lintLapSheet(
    catsHillFacts,
    catsHillSource.stretches.map((s) => s.id),
  );
  const dir = resolve(root, 'courses-src/cats-hill-classic');
  const game = JSON.parse(readFileSync(`${dir}/out/game.json`, 'utf8'));
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const courseBytes = readFileSync(`${dir}/course.json`),
    course = JSON.parse(courseBytes);
  // Race-calendar-only source edits do not move coordinates. Independently verify the
  // pinned route/start/units frame below; full geometry provenance stays a separate gate.
  const frameSha256 = sha(JSON.stringify([course.route, course.start, course.units]));
  const lapDir = process.argv[process.argv.indexOf('--lap-dir') + 1];
  if (!process.argv.includes('--lap-dir') || !lapDir)
    throw new Error('requires --lap-dir <reference sheet directory>');
  if (
    sha(readFileSync(resolve(lapDir, 'cats-hill-lap-reference-2026-12-10.md'))) !==
    lapReferenceSha256
  )
    throw new Error('lap reference changed; explicitly reconcile observations before compiling');
  const hash = createHash('sha256')
    .update(readFileSync(`${dir}/route.gpx`))
    .digest('hex');
  if (game.inputs.routeSha256 !== hash) throw new Error('stale game route; regenerate geometry');
  const result = compileDressing(
    catsHillSource,
    { ...catsHillSource.route, sha256: hash, frameSha256 },
    game.sectors,
  );
  writeFileSync(
    `${dir}/out/dressing.json`,
    await format(JSON.stringify(result), { parser: 'json' }),
  );
  await recordGeneratedStage('cats-hill-classic', 'dressing', { '@lap': lapDir });
  console.log('cats-hill-classic: compiled real-route dressing');
} finally {
  await server.close();
}
