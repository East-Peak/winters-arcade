/* global window */
// The moto ahead of the chase camera with cyclists near it, round look at 540 lines, styles 0 and
// 0.5: the full frame and a crop around the moto, which the sim keeps 40 m or more ahead. Display only.
// usage: npm run build && node scripts/moto-chase.mjs <out-dir> [s=600]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { withBrowserAndServer } from './lib/harness.mjs';

const dir = resolve(process.argv[2] ?? 'look');
const s = process.argv[3] ?? '600';
mkdirSync(dir, { recursive: true });

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  for (const style of [0, 0.5]) {
    await page.goto(
      `${url}?probe&play&s=${s}&freeze&seed=1&silent&res=540&riders=round&style=${style}`,
    );
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 8, null, {
      timeout: 60_000,
      polling: 50,
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: resolve(dir, `chase-${style}.png`) });
    await page.screenshot({
      path: resolve(dir, `chase-${style}-riders.png`),
      clip: { x: 560, y: 380, width: 220, height: 220 },
    });
    await page.screenshot({
      path: resolve(dir, `chase-${style}-crop.png`),
      clip: { x: 490, y: 170, width: 240, height: 135 },
    });
  }
  await context.close();
  console.log(`wrote ${dir}`);
});
