/* global window, document, performance */
// Captures one frame from each shot of the title flyby (?flyby) on the Winters course, round riders
// at 540 lines, as a labelled sheet. Display only, not part of any check.
// usage: npm run build && node scripts/flyby-shots.mjs <out-file.png> [--course=winters] [--into=<seconds into the shot>] [--phone]
import { devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserAndServer } from './lib/harness.mjs';

const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'flyby-shots.png');
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(`--${name}=`.length) : fallback;
};
const course = flag('course', 'winters');
const into = Number(flag('into', '3.5'));
const phone = args.includes('--phone');
const dir = dirname(out);
mkdirSync(dir, { recursive: true });
// Keep in step with src/render/flyby.ts.
const NAMES = ['roadside', 'head-on', 'overhead', 'low-rear', 'orbit', 'moto'];
const SECONDS = [6, 5.5, 6.5, 5, 7, 6];
const CYCLE = SECONDS.reduce((a, b) => a + b, 0);
const starts = SECONDS.map((_, i) => SECONDS.slice(0, i).reduce((a, b) => a + b, 0));

await withBrowserAndServer(async ({ browser, url }) => {
  const context = await browser.newContext(
    phone ? devices['iPhone 13'] : { viewport: { width: 1280, height: 720 } },
  );
  const page = await context.newPage();
  const cells = [];
  await page.goto(`${url}?probe&flyby&silent&seed=1&course=${course}${flag('extra', '')}`);
  await page.waitForFunction(() => (window.__wintersRendered ?? 0) >= 5, null, {
    timeout: 60_000,
    polling: 50,
  });
  for (let i = 0; i < NAMES.length; i++) {
    // Wait for the clock (the page's own, in seconds) to be `into` seconds into shot i.
    const target = starts[i] + into;
    await page.waitForFunction(
      ([t, cycle, len]) => {
        const now = (performance.now() / 1000) % cycle;
        return now >= t && now < t + len;
      },
      [target, CYCLE, 0.5],
      { timeout: 120_000, polling: 25 },
    );
    const file = resolve(dir, `flyby-${NAMES[i]}.png`);
    await page.screenshot({ path: file });
    cells.push({ file, label: `${NAMES[i]} (${into} s into the shot)` });
  }
  await context.close();
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#15141a;color:#fff;font:600 20px/1 system-ui,sans-serif}
    h1{margin:0;padding:12px 16px;font-size:20px}
    .grid{display:grid;grid-template-columns:repeat(${phone ? 6 : 2},${phone ? 300 : 960}px);gap:6px;padding:0 6px 6px}
    figure{margin:0;position:relative}img{display:block;width:${phone ? 300 : 960}px;height:auto}
    figcaption{position:absolute;left:0;top:0;padding:8px 12px;background:rgba(0,0,0,.72)}
  </style><h1>Title flyby shots, ${course} course, round riders at 540 lines</h1><div class="grid">${cells
    .map(
      (c) =>
        `<figure><img src="${pathToFileURL(c.file).href}"><figcaption>${c.label}</figcaption></figure>`,
    )
    .join('')}</div>`;
  const sheet = await browser.newContext({
    viewport: { width: phone ? 1850 : 1938, height: 1700 },
  });
  const sp = await sheet.newPage();
  const htmlFile = resolve(dir, 'flyby-sheet.html');
  writeFileSync(htmlFile, html);
  await sp.goto(pathToFileURL(htmlFile).href);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: out, fullPage: true });
  await sheet.close();
  console.log(`wrote ${out}`);
});
