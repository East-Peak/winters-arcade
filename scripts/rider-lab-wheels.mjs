/* global window, document */
// Close-ups of the drive side (chainring, chain, cassette, derailleur), the left side (rotors) and
// the rear wheel at two wheel angles, the rider on the bike at style 0.5. Display only.
// usage: npm run build && node scripts/rider-lab-wheels.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { withBrowserAndServer } from './lib/harness.mjs';

const dir = resolve(process.argv[2] ?? 'look');
mkdirSync(dir, { recursive: true });

const VIEWS = [
  ['drivetrain-right', 'yaw=90&pitch=0&ortho=1.6&ty=0.5&tz=0.45', 0],
  ['wheels-left', 'yaw=-90&pitch=0&ortho=2.2&ty=0.6&tz=0', 0],
  ['wheel-rear-0', 'yaw=90&pitch=0&ortho=0.9&ty=0.5&tz=0.75', 0],
  ['wheel-rear-45', 'yaw=90&pitch=0&ortho=0.9&ty=0.5&tz=0.75', 45],
  ['pedal-height-rear', 'yaw=0&pitch=0&ortho=0.9&ty=0.45&tz=0', 0],
];

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await context.newPage();
  for (const [name, view, crank] of VIEWS) {
    await page.goto(
      `${url}?riderlab&riders=round&style=0.5&kit=1&pose=seated&crank=${crank}&res=720&${view}`,
    );
    await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
      timeout: 60_000,
      polling: 50,
    });
    await page.evaluate(() => document.querySelector('div[style*="position: fixed"]')?.remove?.());
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(dir, `${name}.png`) });
  }
  await context.close();
  console.log(`wrote ${dir}`);
});
