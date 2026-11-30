/* global window, URL */
// Dev aid: renders the prop library on a contact sheet and captures PNGs.
// usage: node scripts/prop-sheet.mjs <outDir> [--items id,id,...] [--only family,family,...]
// Takes no part in the game build. Run one browser job at a time.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const outDir = args.find((a) => !a.startsWith('--')) ?? 'prop-sheets';
const itemsAt = args.indexOf('--items');
const items = itemsAt >= 0 ? (args[itemsAt + 1] ?? '').split(',').filter(Boolean) : [];
const onlyAt = args.indexOf('--only');
const only = onlyAt >= 0 ? (args[onlyAt + 1] ?? '').split(',').filter(Boolean) : [];
mkdirSync(outDir, { recursive: true });

const server = await createServer({
  configFile: fileURLToPath(new URL('./prop-sheet/vite.config.mjs', import.meta.url)),
});
await server.listen();
const base = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const families = [
  'fence',
  'pole',
  'sign',
  'farm building',
  'farm equipment',
  'town',
  'structure',
  'nature',
  'spectator',
];
const slug = (s) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

async function shot(file, query, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => m.type() === 'error' && console.error(file, m.text()));
  page.on('pageerror', (e) => console.error(file, e.message));
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.__sheetReady === true, null, { timeout: 60000 });
  await page.screenshot({ path: `${outDir}/${file}` });
  await page.close();
}

try {
  if (items.length === 0) {
    if (only.length === 0) {
      await shot('sheet-clean.png', 'view=all&res=clean', 2400, 1350);
      await shot('sheet-pixel-540.png', 'view=all&res=pixel', 1920, 1080);
    }
    for (const f of families.filter((name) => only.length === 0 || only.includes(name))) {
      await shot(
        `family-${slug(f)}.png`,
        `view=family:${encodeURIComponent(f)}&res=clean&labels=1`,
        2000,
        1125,
      );
    }
  } else {
    for (const id of items) {
      await shot(
        `item-${slug(id)}.png`,
        `view=item:${encodeURIComponent(id)}&res=clean`,
        1280,
        720,
      );
    }
  }
} finally {
  await browser.close();
  await server.close();
}
