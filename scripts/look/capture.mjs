/* global window, document, Image, requestAnimationFrame, setTimeout, clearTimeout */
// Worker only. Never builds or installs. Every shot gets a new browser context (no saved choices).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { URL, URLSearchParams } from 'node:url';
import { preview } from 'vite';
import { loadModules } from '../lib/viteLoad.mjs';
import { launchChromium } from '../lib/harness.mjs';
import {
  resolveShotQuery,
  PACKS,
  VIEWPORTS,
  buildUrl,
  selectPacks,
  validatePack,
  sheetLayout,
  summarizeFrames,
  verifyCourse,
  prepareShot,
} from './lib.mjs';
const { values } = parseArgs({
  options: {
    dist: { type: 'string' },
    base: { type: 'string' },
    packs: { type: 'string', default: 'changed' },
    files: { type: 'string' },
    out: { type: 'string', default: 'look-output' },
  },
});
if (process.env.LOOK_WORKER !== '1')
  throw new Error('Capture is worker-only: set LOOK_WORKER=1 on the worker Mac');
if (values.base && values.dist) throw new Error('Choose --base or --dist');
if (values.packs.split(',').includes('changed') && !values.files)
  throw new Error('changed requires --files (NUL-separated diff paths)');
const paths = values.files
  ? (await readFile(values.files, 'utf8')).split('\0').filter(Boolean)
  : [];
const names = selectPacks(values.packs.split(','), PACKS, paths);
if (!names.length) {
  console.log('No visual packs selected.');
  process.exit(0);
}
const out = resolve(values.out);
await mkdir(out, { recursive: true });
let server, browser, sceneLoader, nevadaQuery;
const manifest = {
  renderer: 'Chromium SwiftShader (worker throughput, not device GPU fps)',
  packs: [],
  failures: 0,
};
try {
  let base = values.base;
  if (!base) {
    const dist = resolve(values.dist ?? 'dist');
    await readFile(join(dist, 'index.html'));
    server = await preview({
      configFile: false,
      root: process.cwd(),
      build: { outDir: dist },
      preview: { host: '127.0.0.1', port: 0, open: false },
      logLevel: 'warn',
    });
    base = server.resolvedUrls.local[0];
  }
  browser = await launchChromium();
  for (const name of names) {
    const pack = validatePack(
      JSON.parse(await readFile(new URL(`./packs/${name}.json`, import.meta.url), 'utf8')),
    );
    const dir = join(out, name);
    await mkdir(dir, { recursive: true });
    const tiles = [],
      shots = [];
    for (const shot of pack.shots) {
      const result = {
        name: shot.name,
        query: shot.query,
        viewport: VIEWPORTS[shot.viewport],
      };
      let context;
      try {
        let query = shot.query;
        if (new URLSearchParams(query).has('atScene')) {
          if (values.base) throw new Error('Scene shots require --dist from this checkout');
          if (!nevadaQuery) {
            sceneLoader = await loadModules(['/scripts/look/nevadaCity.ts']);
            nevadaQuery = sceneLoader.modules[0].nevadaCityQueries();
          }
          query = nevadaQuery(query);
        }
        if (/atLap=|atFinish=|atCorner=/.test(query)) {
          if (values.base)
            throw new Error(
              'Anchored shots require --dist from this checkout; preview source cannot be verified',
            );
          const id = new URLSearchParams(query).get('course');
          if (!/^[a-z0-9-]+$/.test(id ?? '')) throw new Error('Invalid anchor course');
          const game = JSON.parse(
            await readFile(
              new URL(`../../courses-src/${id}/out/game.json`, import.meta.url),
              'utf8',
            ),
          );
          query = resolveShotQuery(query, {
            length: game.sectors.at(-1).gameEnd,
            corners: game.corners,
          });
        }
        const url = buildUrl(base, query);
        Object.assign(result, { query: new URL(url).search, url });
        if (shot.unavailable) throw new Error(shot.unavailable);
        context = await browser.newContext({
          viewport: result.viewport,
          deviceScaleFactor: 1,
          hasTouch: shot.viewport.startsWith('phone'),
          reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(url, { waitUntil: 'load', timeout: 60000 });
        await page.waitForFunction(() => window.__look === true || window.__lookError, null, {
          timeout: 120000,
        });
        const failure = await page.evaluate(() => window.__lookError);
        if (failure) throw new Error(failure);
        const state = await page.evaluate(() => ({
          course: window.__winters?.courseId,
          s: window.__winters?.s,
          time: window.__winters?.time,
          riders: window.__winters?.riders?.length,
        }));
        verifyCourse(shot.query, state.course);
        Object.assign(result, { state });
        if (errors.length) throw new Error(errors.join('\n'));
        await prepareShot(page, shot);
        const png = await page.screenshot({ path: join(dir, `${shot.name}.png`) });
        // Sample fresh rendered frames, not repeated reads of the last counter. Deadline catches stalled rendering.
        const samples = await page.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const frames = [];
              let last = window.__lookFrame?.sequence;
              const timer = setTimeout(
                () => reject(new Error('120-frame sample timed out')),
                120000,
              );
              function sample() {
                if (window.__lookError) {
                  clearTimeout(timer);
                  reject(new Error(window.__lookError));
                  return;
                }
                const frame = window.__lookFrame;
                if (frame && frame.sequence !== last) {
                  frames.push({ calls: frame.calls, triangles: frame.triangles, ms: frame.ms });
                  last = frame.sequence;
                }
                if (frames.length === 120) {
                  clearTimeout(timer);
                  resolve(frames);
                } else requestAnimationFrame(sample);
              }
              requestAnimationFrame(sample);
            }),
        );
        if (errors.length) throw new Error(errors.join('\n'));
        Object.assign(result, { status: 'ok', metrics: summarizeFrames(samples), samples });
        tiles.push({
          label: shot.name,
          query: result.query,
          src: `data:image/png;base64,${png.toString('base64')}`,
        });
      } catch (error) {
        manifest.failures++;
        Object.assign(result, {
          status: shot.unavailable ? 'unavailable' : 'failed',
          error: error.message,
        });
        tiles.push({
          label: `${shot.name} — ${result.status}`,
          query: result.query,
          error: error.message,
        });
      } finally {
        await context?.close();
      }
      shots.push(result);
      console.log(`${name}/${shot.name}: ${result.status}`);
    }
    // Separate 2D page: no second WebGL scene and no native image dependency.
    const sheetPage = await browser.newPage();
    const sheets = sheetLayout(tiles.length);
    for (const [index, layout] of sheets.entries()) {
      const png = await sheetPage.evaluate(
        async ({ layout, tiles }) => {
          const canvas = document.createElement('canvas');
          canvas.width = layout.width;
          canvas.height = layout.height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#e8e5de';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          for (const box of layout.tiles) {
            const tile = tiles[box.index];
            ctx.fillStyle = '#282631';
            ctx.fillRect(box.x, box.y, box.width, box.imageHeight);
            if (tile.src) {
              const img = new Image();
              img.src = tile.src;
              await img.decode();
              const scale = Math.min(box.width / img.width, box.imageHeight / img.height);
              ctx.drawImage(
                img,
                box.x + (box.width - img.width * scale) / 2,
                box.y + (box.imageHeight - img.height * scale) / 2,
                img.width * scale,
                img.height * scale,
              );
            }
            const lines = (text) => text.match(/.{1,70}/g) ?? [];
            ctx.font = '13px monospace';
            ctx.fillStyle = '#ffb4a9';
            if (tile.error)
              lines(tile.error)
                .slice(0, 10)
                .forEach((line, i) => ctx.fillText(line, box.x + 8, box.y + 30 + i * 18));
            ctx.fillStyle = '#17151b';
            ctx.font = 'bold 15px monospace';
            ctx.fillText(tile.label, box.x + 8, box.y + box.imageHeight + 20, box.width - 16);
            ctx.font = '12px monospace';
            lines(tile.query)
              .slice(0, 4)
              .forEach((line, i) =>
                ctx.fillText(line, box.x + 8, box.y + box.imageHeight + 38 + i * 14),
              );
          }
          return canvas.toDataURL('image/png').split(',')[1];
        },
        { layout, tiles },
      );
      await writeFile(join(dir, `contact-sheet-${index + 1}.png`), Buffer.from(png, 'base64'));
    }
    await sheetPage.close();
    manifest.packs.push({ name, shots });
    await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  }
} finally {
  await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await browser?.close();
  await server?.close();
  await sceneLoader?.close();
}
if (manifest.failures) process.exitCode = 1;
