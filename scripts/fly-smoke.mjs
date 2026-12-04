// Fly camera smoke shots (display only, not part of any check): opens ?fly, flies, jumps and saves a screenshot.
// usage: npm run build && node scripts/fly-smoke.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { withBrowserAndServer } from './lib/harness.mjs';

const dir = resolve(process.argv[2] ?? 'fly-smoke');
mkdirSync(dir, { recursive: true });
await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  await page.goto(`${url}?fly=820&course=winters`);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: resolve(dir, '1-start.png') });
  await page.keyboard.down('e');
  await page.keyboard.down('d');
  await page.waitForTimeout(1200);
  await page.keyboard.up('e');
  await page.keyboard.up('d');
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.mouse.move(540, 420, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(dir, '2-moved.png') });
  await page.keyboard.press('g');
  await page.keyboard.type('5880');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(5000);
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('p')]);
  await download.saveAs(resolve(dir, download.suggestedFilename()));
  console.log('saved', download.suggestedFilename());
  await page.screenshot({ path: resolve(dir, '3-jumped.png') });
  console.log(await page.textContent('.fly-where'));
});
