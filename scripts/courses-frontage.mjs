// Compact render evidence; raw OSM remains outside the repo. No build or browser.
import { recordGeneratedStage } from './course-manifest.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import { format } from 'prettier';
const directory = process.argv[2],
  mapDirectory = process.argv[3];
if (!directory || !mapDirectory)
  throw new Error(
    'Usage: node scripts/courses-frontage.mjs <local-built directory> <local-maps directory>',
  );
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
    if (process.env.COURSE_SELECTED_ID && process.env.COURSE_SELECTED_ID !== id) continue;
    const dir = `courses-src/${id}`,
      read = (f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
    const character = read('out/sheet.json').character;
    const xml = readFileSync(`${directory}/${id}.osm`, 'utf8');
    const plane = makePlane(character.origin.lat, character.origin.lon);
    const route = makeRoute(
      routePoints(readFileSync(`${dir}/route.gpx`, 'utf8'), read('course.json').route.track),
    );
    const features = parseLocalBuilt(xml, plane).features;
    // The built extract omits water. Read mapped water geometry from the existing map extract.
    const waterXml = mapDirectory ? readFileSync(`${mapDirectory}/${id}.osm`, 'utf8') : '';
    if (waterXml) {
      const ids = new Set(features.map((f) => f.id));
      features.push(
        ...parseLocalBuilt(waterXml, plane).features.filter(
          (f) => f.tags.natural === 'water' && !ids.has(f.id),
        ),
      );
    }
    const data = compileFrontage(character, features, route);
    if (waterXml)
      data.source += `; water input SHA-256 ${createHash('sha256').update(waterXml).digest('hex')}`;
    data.source += `; input SHA-256 ${createHash('sha256').update(xml).digest('hex')}`;
    writeFileSync(
      `${dir}/out/frontage.json`,
      await format(JSON.stringify(data), { parser: 'json' }),
    );
    await recordGeneratedStage(id, 'frontage', { '@built': directory, '@map': mapDirectory });
    console.log(id, data.runs.length, 'runs', data.buildings.length, 'mapped buildings');
  }
} finally {
  await server.close();
}
