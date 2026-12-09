// Dev aid: plays a run in a headless browser with simple inputs and screenshots key moments.
// usage: node scripts/play.mjs <outDir> [baseUrl] [desktop|phone]
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const [outDir = 'shots', base = 'http://localhost:5199/', device = 'desktop'] =
  process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext(
  device === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 810 } },
);
const page = await context.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
page.on('pageerror', (e) => problems.push(e.message));
const shot = (name) => page.screenshot({ path: `${outDir}/${device}-${name}.png` });

await page.goto(base);
await page.waitForTimeout(1800);
await shot('1-title');
for (const selector of ['[data-menu-id="single-race"]', 'button.race-play']) {
  if (device === 'phone') await page.locator(selector).tap();
  else await page.locator(selector).click();
}
await page.waitForTimeout(2500);
await shot('2-racing');
if (device === 'phone') {
  // Hold the left steering zone: drift over the yellow line and meet the ref.
  const { width, height } = page.viewportSize();
  await page.touchscreen.tap(width * 0.5, height - 80);
  await page.waitForTimeout(600);
  await shot('3-attack');
} else {
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  await shot('3-attack');
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(1500);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(700);
  await shot('4-over-the-line');
}
// Let the run finish (software rendering is slow; allow plenty of wall-clock).
await page.getByRole('button', { name: /race again/i }).waitFor({ timeout: 400000 });
await page.waitForTimeout(500);
await shot('5-results');
console.log(JSON.stringify({ device, problems }));
await browser.close();
