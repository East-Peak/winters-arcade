// Offline only. Add measured frontage to existing sheets without refreshing other layers.
// npm run courses:character -- --local-built /path/to/local-built [--course <id>]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (key) => args[args.indexOf(key) + 1];
const reportOnly = args.includes('--report-only');
if (
  !reportOnly &&
  (!args.includes('--local-built') ||
    !option('--local-built') ||
    option('--local-built').startsWith('--'))
)
  throw new Error('usage: courses:character --local-built <dir> [--course <id>]');
const only = args.includes('--course') ? option('--course') : undefined;
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { routePoints } = await server.ssrLoadModule('/src/courseSheet/extract.ts');
  const { makePlane, makeRoute } = await server.ssrLoadModule('/src/courseSheet/geo.ts');
  const { parseLocalBuilt, buildCharacter } = await server.ssrLoadModule(
    '/src/courseSheet/character.ts',
  );
  const { characterComparison } = await server.ssrLoadModule('/src/courseSheet/characterReport.ts');
  const { renderSheetHtml } = await server.ssrLoadModule('/src/courseSheet/sheetHtml.ts');
  const { readSeedFile } = await server.ssrLoadModule('/src/courseSheet/extractFiles.ts');
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  const rows = [];
  const failures = [];
  for (const id of readdirSync(resolve(root, 'courses-src')).sort()) {
    if (only && id !== only) continue;
    const dir = resolve(root, 'courses-src', id);
    if (!existsSync(resolve(dir, 'out/game.json')) || !existsSync(resolve(dir, 'out/road.json')))
      continue;
    try {
      if (reportOnly) {
        const sheet = read(resolve(dir, 'out/sheet.json'));
        if (!sheet.character) throw new Error('missing character sheet');
        rows.push(characterComparison(id, read(resolve(dir, 'out/look.json')), sheet.character));
        continue;
      }
      const course = read(resolve(dir, 'course.json'));
      const sheet = read(resolve(dir, 'out/sheet.json'));
      const route = makeRoute(
        routePoints(readFileSync(resolve(dir, course.route.file), 'utf8'), course.route.track),
      );
      if (sheet.course !== id || Math.abs(sheet.route.lengthM - route.length) > 1)
        throw new Error('sheet route identity/length mismatch; regenerate the sheet');
      const plane = makePlane(route.pts[0].lat, route.pts[0].lon);
      const bytes = readSeedFile(resolve(option('--local-built'), `${id}.osm`), 256_000_000);
      if (!bytes) throw new Error('missing local built file');
      const character = buildCharacter(
        route,
        parseLocalBuilt(new globalThis.TextDecoder().decode(bytes), plane),
        plane,
      );
      character.source += `; ${id}.osm; SHA-256 ${createHash('sha256').update(bytes).digest('hex')}`;
      const next = { ...sheet, character };
      const json = `${JSON.stringify(next, null, 1)}\n`;
      const html = renderSheetHtml(next);
      writeFileSync(resolve(dir, 'out/sheet.json'), json);
      writeFileSync(resolve(dir, 'out/sheet.html'), html);
      const biome = read(resolve(dir, 'out/look.json'));
      rows.push(characterComparison(id, biome, character));
      console.error(`${id}: ${character.summary}`);
    } catch (error) {
      failures.push(id);
      console.error(`${id}: FAILED: ${error.message}`);
    }
  }
  console.log('| Course | Assigned look | Measured frontage (both sides) | Comparison |');
  console.log('| --- | --- | --- | --- |');
  for (const r of rows) console.log(`| ${r.id} | ${r.assigned} | ${r.measured} | ${r.flag} |`);
  console.log(
    `\n${rows.length} succeeded; ${failures.length} failed${failures.length ? `: ${failures.join(', ')}` : ''}.`,
  );
  if (!rows.length || failures.length) process.exitCode = 1;
} finally {
  await server.close();
}
