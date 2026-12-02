/* global window */
// Dev aid: screenshots of the running game at given course positions, desktop and phone.
// usage: node scripts/shot.mjs <outDir> [baseUrl] [s,s,...]
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';
import { courseFromProbe, firstKomAt } from './lib/course.mjs';
import { waitForBake } from './lib/bake.mjs';

const [outDir = 'shots', base = 'http://localhost:5199/', given] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const targets = [
  { name: 'desktop', options: { viewport: { width: 1440, height: 810 } } },
  { name: 'phone', options: { ...devices['iPhone 13'] } },
];
/** Where to look when none are given: by the course's own marks, not by distances. */
async function defaultList() {
  const context = await browser.newContext(targets[0].options);
  const page = await context.newPage();
  await page.goto(`${base}?probe&play&freeze`);
  await page.waitForFunction(() => window.__winters?.course);
  const course = courseFromProbe(await page.evaluate(() => window.__winters));
  await context.close();
  const { handUp } = course.feeds[0];
  const top = firstKomAt(course);
  return [handUp - 90, handUp, top - 400, top, top + 240, course.finish.at - 185].join(',');
}
const list = given ?? (await defaultList());
for (const target of targets) {
  const context = await browser.newContext(target.options);
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && console.error(target.name, m.text()));
  page.on('pageerror', (e) => console.error(target.name, e.message));
  for (const s of list.split(',')) {
    await page.goto(`${base}?probe&play&s=${s}&freeze`);
    await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 6, null, {
      timeout: 90_000,
      polling: 30,
    });
    await waitForBake(page, `${s} m`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${outDir}/${target.name}-${s}.png` });
  }
  await context.close();
}
await browser.close();
