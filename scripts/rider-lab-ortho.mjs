/* global window, document */
// Orthographic side, rear, top and front views of the round rider on the bike at styles 0 and 0.5,
// plus a rear-above three-quarter view like the chase camera's. Display only.
// usage: npm run build && node scripts/rider-lab-ortho.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { withBrowserAndServer } from './lib/harness.mjs';

const dir = resolve(process.argv[2] ?? 'look');
const riders = process.argv[3] ?? 'round'; // 'round' for the rider, 'moto' for the moto ref
mkdirSync(dir, { recursive: true });

const VIEWS = [
  ['side', 'yaw=90&pitch=0&ortho=2.75&ty=1.3&tz=0'],
  ['rear', 'yaw=0&pitch=0&ortho=2.75&ty=1.3&tz=0'],
  ['top', 'yaw=0&pitch=90&ortho=3.2&ty=1.3&tz=0'],
  ['front', 'yaw=180&pitch=0&ortho=2.75&ty=1.3&tz=0'],
  ['rear-above', 'yaw=20&pitch=38&dist=5.0&ty=1.2&tz=0.2'],
  ['3q-front', 'yaw=145&pitch=12&dist=5.2&ty=1.3&tz=0'],
  ['3q-rear', 'yaw=35&pitch=14&dist=5.2&ty=1.3&tz=0'],
  ['cockpit-side', 'yaw=90&pitch=0&ortho=0.8&ty=1.3&tz=-0.62'],
  ['rear-closeup', 'yaw=15&pitch=30&dist=2.4&ty=1.4&tz=0.2'],
];

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await context.newPage();
  for (const style of [0, 0.5, 1]) {
    for (const [name, view] of VIEWS) {
      await page.goto(
        `${url}?riderlab&riders=${riders}&style=${style}&kit=1&pose=seated&crank=0&res=720&${riders === 'moto' ? view.replace('ortho=2.75', 'ortho=4.4').replace('ortho=3.2', 'ortho=4.6') : view}`,
      );
      await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
        timeout: 60_000,
        polling: 50,
      });
      await page.evaluate(() =>
        document.querySelector('div[style*="position: fixed"]')?.remove?.(),
      );
      await page.waitForTimeout(250);
      await page.screenshot({ path: resolve(dir, `ortho-${riders}-${name}-${style}.png`) });
    }
  }
  // The lean with effort, side-on at the Arcade dial: seated (0), working (0.5) and on the rivet (1).
  if (riders === 'round') {
    for (const pose of ['seated', 'working', 'rivet']) {
      await page.goto(
        `${url}?riderlab&riders=round&style=0.5&kit=1&pose=${pose}&crank=0&res=720&yaw=90&pitch=0&ortho=2.75&ty=1.3&tz=0`,
      );
      await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
        timeout: 60_000,
        polling: 50,
      });
      await page.evaluate(() =>
        document.querySelector('div[style*="position: fixed"]')?.remove?.(),
      );
      await page.waitForTimeout(250);
      await page.screenshot({ path: resolve(dir, `effort-${pose}-side-0.5.png`) });
    }
  }
  // Head and neck at all three styles: side, three-quarter and rear-above.
  if (riders === 'round') {
    for (const style of [0, 0.5, 1]) {
      for (const [name, yaw, pitch] of [
        ['side', 90, 2],
        ['three-quarter', 130, 12],
        ['rear-above', 20, 35],
        ['rear', 0, 8],
        ['front', 180, 6],
        ['top', 0, 88],
      ]) {
        await page.goto(
          `${url}?riderlab&riders=round&style=${style}&kit=1&pose=seated&crank=0&res=720&yaw=${yaw}&pitch=${pitch}&dist=1.5`,
        );
        await page.waitForFunction(() => (window.__riderlab?.frames ?? 0) >= 4, null, {
          timeout: 60_000,
          polling: 50,
        });
        await page.evaluate(() => {
          document.querySelector('div[style*="position: fixed"]')?.remove?.();
          const lab = window.__riderlab;
          const d = lab.dims();
          lab.set({ target: [0, (d.head[0] - 0.08) * d.scale, d.head[1] * d.scale] });
        });
        await page.waitForTimeout(250);
        await page.screenshot({ path: resolve(dir, `head-${name}-${style}.png`) });
      }
    }
  }
  await context.close();
  console.log(`wrote ${dir}`);
});
