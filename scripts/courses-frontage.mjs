// Compact render evidence; raw OSM remains outside the repo. No build or browser.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import { format } from 'prettier';
const directory = process.argv[2];
if (!directory) throw new Error('Usage: node scripts/courses-frontage.mjs <local-built directory>');
const server = await createServer({
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { compileFrontage, FRONTAGE_COURSES } = await server.ssrLoadModule(
    '/src/render/frontageLook.ts',
  );
  const { parseLocalBuilt } = await server.ssrLoadModule('/src/courseSheet/character.ts');
  const { makePlane, makeRoute } = await server.ssrLoadModule('/src/courseSheet/geo.ts');
  const { routePoints } = await server.ssrLoadModule('/src/courseSheet/extract.ts');
  for (const id of FRONTAGE_COURSES) {
    const dir = `courses-src/${id}`,
      read = (f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
    const character = read('out/sheet.json').character;
    const xml = readFileSync(`${directory}/${id}.osm`, 'utf8');
    const plane = makePlane(character.origin.lat, character.origin.lon);
    const route = makeRoute(
      routePoints(readFileSync(`${dir}/route.gpx`, 'utf8'), read('course.json').route.track),
    );
    const data = compileFrontage(character, parseLocalBuilt(xml, plane).features, route);
    data.source += `; input SHA-256 ${createHash('sha256').update(xml).digest('hex')}`;
    writeFileSync(
      `${dir}/out/frontage.json`,
      await format(JSON.stringify(data), { parser: 'json' }),
    );
    console.log(id, data.runs.length, 'runs', data.buildings.length, 'mapped buildings');
  }
} finally {
  await server.close();
}
