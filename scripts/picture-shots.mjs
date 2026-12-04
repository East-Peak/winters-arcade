/* global document */
// Picture experiment shots (display only, not part of any check): the same frozen fly-camera views in
// each ?picture= version, as the page shows them on a 2x desktop screen.
// usage: npm run build && node scripts/picture-shots.mjs <out-dir> [--at 5880,2440,820] [--pictures a,b,c,d]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const dir = resolve(args.find((a) => !a.startsWith('--')) ?? 'picture-shots');
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? (args[at + 1] ?? fallback) : fallback;
};
const spots = flag('at', '5880,2440,820').split(',').map(Number);
const pictures = flag('pictures', 'a,b,c,d').split(',');
mkdirSync(dir, { recursive: true });

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 810 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  for (const s of spots) {
    for (const picture of pictures) {
      await page.goto(`${url}?fly=${s}&course=winters&picture=${picture}`);
      await page.waitForTimeout(7000);
      await page.keyboard.press('h');
      const size = await page.evaluate(() => {
        const c = document.querySelector('#view');
        const gl = c.getContext('webgl2') ?? c.getContext('webgl');
        return `${c.width}x${c.height}, samples ${gl ? gl.getParameter(gl.SAMPLES) : '?'}`;
      });
      const file = resolve(dir, `at${s}-${picture}.png`);
      await page.screenshot({ path: file });
      console.log(`${file}  canvas ${size}`);
    }
  }
});
