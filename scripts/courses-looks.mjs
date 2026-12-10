// Rebuild compact browser summaries after compiling courses or refreshing their sheets.
import { recordGeneratedStage } from './course-manifest.mjs';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { createServer } from 'vite';
import { format } from 'prettier';

const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { summarizeCourseLook } = await server.ssrLoadModule('/src/render/courseLook.ts');
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  for (const id of readdirSync(`${root}/courses-src`).sort()) {
    if (process.env.COURSE_SELECTED_ID && process.env.COURSE_SELECTED_ID !== id) continue;
    const dir = `${root}/courses-src/${id}`;
    if (!existsSync(`${dir}/out/game.json`) || !existsSync(`${dir}/out/road.json`)) continue;
    const sheet = existsSync(`${dir}/out/sheet.json`) ? read(`${dir}/out/sheet.json`) : undefined;
    const game = read(`${dir}/out/game.json`);
    const look = summarizeCourseLook(
      id,
      sheet,
      read(`${dir}/course.json`),
      game.sectors.at(-1).realEndM,
    );
    const text = await format(JSON.stringify(look), { parser: 'json' });
    writeFileSync(`${dir}/out/look.json`, text);
    await recordGeneratedStage(id, 'look');
    console.log(`${id}: ${Buffer.byteLength(text)} bytes`);
  }
} finally {
  await server.close();
}
