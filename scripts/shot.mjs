// Dev aid: screenshots of the running game at given course positions, desktop and phone.
// usage: node scripts/shot.mjs <outDir> [baseUrl] [s,s,...]
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const [outDir = 'shots', base = 'http://localhost:5199/', list = '60,150,700,1100,1340,1800'] =
  process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const targets = [
  { name: 'desktop', options: { viewport: { width: 1440, height: 810 } } },
  { name: 'phone', options: { ...devices['iPhone 13'] } },
];
for (const target of targets) {
  const context = await browser.newContext(target.options);
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && console.error(target.name, m.text()));
  page.on('pageerror', (e) => console.error(target.name, e.message));
  for (const s of list.split(',')) {
    await page.goto(`${base}?probe&play&s=${s}&freeze`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outDir}/${target.name}-${s}.png` });
  }
  await context.close();
}
await browser.close();
