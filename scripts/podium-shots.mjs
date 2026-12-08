/* global window, document */
// Dev aid: the after-race podium on screen, in the three shapes, with how big it stands (pixels).
// usage: node scripts/podium-shots.mjs <outDir> <label> [baseUrl] [course]
//   writes <outDir>/<label>-<shape>-<n>.png (1 podium, 2 prize, 3 pushed in, 4 receipt, 5 results) and <outDir>/<label>-metrics.json
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const [outDir = 'podium-shots', label = 'now', base = 'http://localhost:4173/', course = 'slice'] =
  process.argv.slice(2);
mkdirSync(outDir, { recursive: true });

const shapes = {
  desktop: { viewport: { width: 1400, height: 870 }, deviceScaleFactor: 1 },
  'phone-landscape': {
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  'phone-portrait': {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};
// Just short of each course's finish at its default laps, for a bunch that is carried there.
// Berkeley is two laps: one whole lap (5,230 m) and the road to the line (3,870 m).
const FINISH = { slice: 1950, winters: 5500, berkeley: 9070 };

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const metrics = {};
for (const [shape, options] of Object.entries(shapes)) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(shape, e.message));
  await page.goto(`${base}?probe&play&course=${course}&s=${FINISH[course]}&place=1&seed=7&silent`);
  await page.waitForSelector('.wp-root:not(.wp-none)', { timeout: 120_000 });
  const beat = (n) =>
    page.waitForFunction((b) => document.querySelector('.wp-root')?.dataset.beat === b, String(n), {
      timeout: 60_000,
    });
  const read = () => page.evaluate(() => window.__wintersDebug?.podium?.() ?? null);
  const at = {};
  // Beat 1 is up for 1.6 s: look at it once it has settled, with the card not yet over it.
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${outDir}/${label}-${shape}-1.png` });
  at.whole = await read();
  await beat(2);
  await page.waitForTimeout(2800);
  await page.screenshot({ path: `${outDir}/${label}-${shape}-2.png` });
  at.card = await read();
  // The end of the slow push in (8 s after the podium came up).
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${outDir}/${label}-${shape}-3.png` });
  at.pushed = await read();
  // The receipt, then the results card that stands over the podium.
  await page.waitForTimeout(700);
  await page.locator('.wp-next').click();
  await beat(3);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${outDir}/${label}-${shape}-4.png` });
  await page.waitForTimeout(700);
  await page.locator('.wp-next').click();
  await page.waitForSelector('.screen.over-podium, .screen .card', { timeout: 20_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/${label}-${shape}-5.png` });
  at.results = await read();
  metrics[shape] = at;
  await context.close();
}
await browser.close();
writeFileSync(`${outDir}/${label}-metrics.json`, JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics));
